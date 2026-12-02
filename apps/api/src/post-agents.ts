import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { postContent, type Business, type BrandProfile, type PostContent, type Strategy } from "@aou/shared";
import type { EmbeddingProvider } from "./embeddings.js";
import { extractJson } from "./interview/graph.js";
import type { LLMProvider } from "./llm.js";
import type { Store } from "./store.js";

const MAX_ROUNDS = 3; // initial draft + up to 2 regenerations after combine conflicts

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
});

const CULTURE_DISCLAIMER = "Culture notes (AI guidance, not religious or legal advice)";

/**
 * Sub-agent pipeline: market analysis -> thaqafa (local culture) check -> creative -> combine.
 * The combine step checks the draft against the market and culture notes; on a conflict the
 * creative regenerates with the issue as feedback (at most MAX_ROUNDS drafts in total).
 */
export function buildPostGraph(llm: LLMProvider, onStep: (s: "researching" | "writing", research?: string) => Promise<void>) {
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
      await onStep("writing", `${s.market}\n${CULTURE_DISCLAIMER}:\n${culture}`);
      return { culture };
    })
    .addNode("creativeAgent", async (s) => {
      const prompt = [
        { role: "system" as const, content: "You are a copywriter. Return ONLY JSON: headline, body, hashtags (string[]), imagePrompt (a visual description for an image generator, no text in image)." },
        { role: "user" as const, content: `${s.context}\nChannel: ${s.channel}\nRequest: ${s.request}\nMarket analysis:\n${s.market}\n${CULTURE_DISCLAIMER}:\n${s.culture}${s.issue ? `\nThe previous draft conflicted with the checks: ${s.issue}. Fix it.` : ""}` },
      ];
      let err: unknown;
      for (let i = 0; i < 2; i++) {
        try { return { content: postContent.parse(extractJson(await llm.complete(prompt))), rounds: s.rounds + 1, issue: "" }; } catch (e) { err = e; }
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
    .addEdge(START, "marketAgent")
    .addEdge("marketAgent", "cultureAgent")
    .addEdge("cultureAgent", "creativeAgent")
    .addEdge("creativeAgent", "combineAgent")
    .addConditionalEdges("combineAgent", (s) => (s.issue && s.rounds < MAX_ROUNDS ? "creativeAgent" : END), ["creativeAgent", END])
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
      const graph = buildPostGraph(llm, async (step, research) => {
        await store.updatePost(postId, { status: step, ...(research ? { research } : {}) });
      });
      const out = await graph.invoke({
        context, country: b.country ?? "unknown", request: post.request,
        channel: post.channel ?? st.strategy.channels[0]!, market: "", culture: "", issue: "", rounds: 0, content: null,
      });
      await store.updatePost(postId, { status: "draft_ready", content: out.content, error: null });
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
