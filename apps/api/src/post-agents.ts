import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { audiencePersona, postContent, type AudiencePersona, type Business, type BrandProfile, type PersonaNote, type PostContent, type Strategy } from "@aou/shared";
import type { EmbeddingProvider } from "./embeddings.js";
import { extractJson } from "./interview/graph.js";
import type { LLMProvider } from "./llm.js";
import type { Store } from "./store.js";

const MAX_ROUNDS = 3; // initial draft + up to 2 regenerations after combine conflicts
const MAX_PERSONAS = 3; // spec: 1-3 persona sub-agents review the combined draft

const State = Annotation.Root({
  context: Annotation<string>(),
  country: Annotation<string>(),
  request: Annotation<string>(),
  channel: Annotation<string>(),
  market: Annotation<string>(),
  culture: Annotation<string>(),
  issue: Annotation<string>(),
  rounds: Annotation<number>(),
  content: Annotation<PostContent | null>(),
  personas: Annotation<AudiencePersona[]>(),
  pIdx: Annotation<number>(),
  notes: Annotation<PersonaNote[]>(),
  firstDraft: Annotation<PostContent | null>(),
  /** Persona feedback waiting to be folded into a regeneration. */
  opinion: Annotation<string>(),
  /** True when the running regeneration was requested by a persona (routes back to the personas). */
  forPersona: Annotation<boolean>(),
});

const CULTURE_DISCLAIMER = "Culture notes (AI guidance, not religious or legal advice)";

export type StepPatch = { research?: string; content?: PostContent | null };

/**
 * Sub-agent pipeline: market analysis -> thaqafa (local culture) check -> creative -> combine.
 * The combine step checks the draft against the market and culture notes; on a conflict the
 * creative regenerates with the issue as feedback (at most MAX_ROUNDS drafts in total).
 * The accepted combined draft is then reviewed by 1-3 audience personas, one after another;
 * after each persona that objects, the creative regenerates with that feedback. The user sees
 * the combined draft first (persisted when persona review starts) and the refined one after.
 */
export function buildPostGraph(llm: LLMProvider, onStep: (s: "researching" | "writing" | "reviewing", patch?: StepPatch) => Promise<void>) {
  return new StateGraph(State)
    .addNode("marketAgent", async (s) => {
      await onStep("researching");
      const market = (await llm.complete([
        { role: "system", content: "You are a marketing researcher. Give 4-6 short bullet points: audience angle, timely hooks, what to avoid. No fluff." },
        { role: "user", content: `${s.context}\nChannel: ${s.channel}\nPost request: ${s.request}` },
      ])).trim();
      return { market };
    })
    .addNode("cultureAgent", async (s) => {
      const culture = (await llm.complete([
        { role: "system", content: "You are a local culture advisor for marketing content (thaqafa). Given the business country, list 2-4 short notes: relevant occasions, customs, sensitivities and anything to avoid (for example halal/haram considerations in Muslim-majority countries). Say 'no concerns' when nothing applies. This is AI guidance, not religious or legal advice." },
        { role: "user", content: `Country: ${s.country}\nPost request: ${s.request}\nMarket analysis:\n${s.market}` },
      ])).trim();
      await onStep("writing", { research: `${s.market}\n${CULTURE_DISCLAIMER}:\n${culture}` });
      return { culture };
    })
    .addNode("creativeAgent", async (s) => {
      const prompt = [
        { role: "system" as const, content: "You are a copywriter. Return ONLY JSON: headline, body, hashtags (string[]), imagePrompt (a visual description for an image generator, no text in image)." },
        { role: "user" as const, content: `${s.context}\nChannel: ${s.channel}\nRequest: ${s.request}\nMarket analysis:\n${s.market}\n${CULTURE_DISCLAIMER}:\n${s.culture}${s.issue ? `\nThe previous draft conflicted with the checks: ${s.issue}. Fix it.` : ""}${s.opinion ? `\nAudience feedback to address: ${s.opinion}` : ""}` },
      ];
      let err: unknown;
      for (let i = 0; i < 2; i++) {
        try { return { content: postContent.parse(extractJson(await llm.complete(prompt))), rounds: s.rounds + 1, issue: "", opinion: "" }; } catch (e) { err = e; }
      }
      throw new Error(`writer failed: ${(err as Error).message}`);
    })
    .addNode("combineAgent", async (s) => {
      const raw = await llm.complete([
        { role: "system", content: 'You are a strict marketing editor. Check the draft against the market analysis and culture notes: does anything in the draft contradict them, miss a "what to avoid", or break a cultural note? Return ONLY JSON: {"conflict": true|false, "issue": "what conflicts, in one sentence, or empty"}.' },
        { role: "user", content: `Market analysis:\n${s.market}\n${CULTURE_DISCLAIMER}:\n${s.culture}\nDraft:\n${JSON.stringify(s.content)}` },
      ]);
      // A malformed verdict is treated as no conflict: a broken editor must not loop forever.
      let verdict: { conflict: boolean; issue: string } = { conflict: false, issue: "" };
      try {
        const v = extractJson(raw) as { conflict?: unknown; issue?: unknown };
        verdict = { conflict: v.conflict === true, issue: typeof v.issue === "string" ? v.issue.slice(0, 300) : "" };
      } catch { /* keep default */ }
      return verdict.conflict ? { issue: verdict.issue } : { issue: "" };
    })
    .addNode("personaSetup", async (s) => {
      const firstDraft = s.content;
      let personas: AudiencePersona[] = [];
      try {
        const raw = await llm.complete([
          { role: "system", content: 'You are an audience strategist. From the business and market analysis, define 1 to 3 distinct audience personas who should react to this post. Return ONLY a JSON array: [{"name": "short label", "segment": "who they are in one line"}].' },
          { role: "user", content: `${s.context}\nChannel: ${s.channel}\nMarket analysis:\n${s.market}` },
        ]);
        const parsed = extractJson(raw);
        const arr = Array.isArray(parsed) ? parsed : (parsed as { personas?: unknown }).personas;
        if (Array.isArray(arr)) {
          personas = arr.map((p) => audiencePersona.safeParse(p)).filter((r) => r.success).map((r) => r.data).slice(0, MAX_PERSONAS);
        }
      } catch { /* a broken strategist must not fail the post */ }
      // Persist the combined draft now so the user sees it before persona updates land.
      if (personas.length) await onStep("reviewing", { content: firstDraft });
      return { firstDraft, personas, pIdx: 0, notes: [], forPersona: false };
    })
    .addNode("personaAgent", async (s) => {
      const p = s.personas[s.pIdx]!;
      let approve = true;
      let note: PersonaNote = { persona: p.name, opinion: "" };
      try {
        const raw = await llm.complete([
          { role: "system", content: `You are a persona reviewer speaking as this audience member: ${p.name} - ${p.segment}. React honestly to the draft post: would it make you stop, engage or buy? Return ONLY JSON: {"approve": true|false, "opinion": "one or two specific sentences"}. Approve only if it truly works for you.` },
          { role: "user", content: `Channel: ${s.channel}\nDraft:\n${JSON.stringify(s.content)}` },
        ]);
        const v = extractJson(raw) as { approve?: unknown; opinion?: unknown };
        approve = v.approve === true;
        note = { persona: p.name, opinion: (typeof v.opinion === "string" ? v.opinion : "").slice(0, 300) };
      } catch { /* a broken persona is treated as neutral */ }
      return { notes: [...s.notes, note], pIdx: s.pIdx + 1, opinion: approve ? "" : note.opinion || "misses this persona", forPersona: !approve };
    })
    .addEdge(START, "marketAgent")
    .addEdge("marketAgent", "cultureAgent")
    .addEdge("cultureAgent", "creativeAgent")
    .addConditionalEdges("creativeAgent", (s) => (s.forPersona ? "personaAgent" : "combineAgent"), ["personaAgent", "combineAgent"])
    .addConditionalEdges("combineAgent", (s) => (s.issue && s.rounds < MAX_ROUNDS ? "creativeAgent" : "personaSetup"), ["creativeAgent", "personaSetup"])
    .addConditionalEdges("personaSetup", (s) => (s.personas.length ? "personaAgent" : END), ["personaAgent", END])
    .addConditionalEdges("personaAgent", (s) => (s.opinion ? "creativeAgent" : s.pIdx >= s.personas.length ? END : "personaAgent"), ["creativeAgent", "personaAgent", END])
    .compile();
}

export function brandContext(b: Business, p: BrandProfile, s: Strategy) {
  return `Business: ${b.name} (${b.industry})\nBrand: ${JSON.stringify(p)}\nStrategy: ${JSON.stringify(s)}`;
}

/** Job handler: loads the post, runs the graph, stores result or failure. Safe to call twice.
 *  With an embedder, the finished post's topic is embedded best-effort for later similarity search
 *  (never fails the post). */
export function makePostHandler(store: Store, llm: LLMProvider, embedder?: EmbeddingProvider) {
  return async (postId: string) => {
    const post = await store.getPost(postId);
    if (!post || post.status === "draft_ready" || post.status === "approved") return;
    try {
      const b = await store.getBusiness(post.businessId);
      const p = await store.getProfile(post.businessId);
      const st = await store.getStrategy(post.businessId);
      if (!b || !p || !st) throw new Error("missing business context");
      // Learning loop: feed back what performed before, and what similar topics already ran.
      let context = brandContext(b, p, st.strategy);
      const top = await store.topPosts(post.businessId, 5);
      if (top.length) {
        context += "\nPast top posts (learn from what worked):";
        for (const t of top) {
          context += `\n- "${t.post.request}" (${t.post.channel ?? "default"}): reach ${t.metrics.reach}, likes ${t.metrics.likes}, comments ${t.metrics.comments}, shares ${t.metrics.shares}${t.metrics.notes ? ` - ${t.metrics.notes}` : ""}`;
        }
      }
      if (embedder) {
        try {
          const vec = await embedder.embed(post.request);
          const similar = (await store.similarEmbeddings(post.businessId, vec, 3)).filter((h) => h.refId !== postId && h.similarity > 0.8);
          if (similar.length) {
            const past = await Promise.all(similar.map((h) => store.getPost(h.refId)));
            const topics = past.filter((x) => x?.content).map((x) => `"${x!.request}"`).join(", ");
            if (topics) context += `\nSimilar past posts (do not repeat the same angle): ${topics}`;
          }
        } catch (e) {
          console.error("similarity lookup failed (post unaffected)", (e as Error).message);
        }
      }
      const graph = buildPostGraph(llm, async (status, patch) => {
        await store.updatePost(postId, { status, ...(patch?.research ? { research: patch.research } : {}), ...(patch?.content ? { content: patch.content } : {}) });
      });
      const out = await graph.invoke({
        context, country: b.country ?? "unknown", request: post.request,
        channel: post.channel ?? st.strategy.channels[0]!, market: "", culture: "", issue: "", rounds: 0, content: null,
        personas: [], pIdx: 0, notes: [], firstDraft: null, opinion: "", forPersona: false,
      });
      const refined = out.firstDraft && JSON.stringify(out.firstDraft) !== JSON.stringify(out.content);
      await store.updatePost(postId, {
        status: "draft_ready", content: out.content, error: null,
        firstDraft: refined ? out.firstDraft : null,
        personaNotes: out.notes.length ? out.notes : null,
      });
      if (embedder && out.content) {
        try {
          const vector = await embedder.embed(`${post.request}\n${out.content.headline}`);
          await store.saveEmbedding(post.businessId, "post", postId, vector);
        } catch (e) {
          console.error("embedding failed (post unaffected)", (e as Error).message);
        }
      }
    } catch (e) {
      await store.updatePost(postId, { status: "failed", error: (e as Error).message.slice(0, 300) });
      throw e;
    }
  };
}
