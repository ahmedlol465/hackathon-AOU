import { randomUUID } from "node:crypto";
import { postAllows, type Business, type BrandProfile, type GenerationRun, type Strategy } from "@aou/shared";
import type { EmbeddingProvider } from "../../../providers/embeddings.js";
import type { LLMProvider } from "../../../providers/llm.js";
import { businessLanguage, withOutputLanguage } from "../../../providers/language.js";
import type { BusinessStore, LearningStore, PlanningStore, PostStore } from "../../../storage/index.js";
import { buildPostGraph } from "./generation/graph.js";
import { withBusiness } from "../../../lib/usage-context.js";
import type { GenerationRepository, PostPatch } from "./generation/repository.js";
import type { EvidenceCollector } from "./generation/evidence.js";
export { buildPostGraph } from "./generation/graph.js";

export function brandContext(b: Business, p: BrandProfile, s: Strategy) {
  // The signup intake is the only place the owner writes freely, so it leads: every
  // prompt stage must be able to quote their words instead of inferring a brand.
  const i = b.intake ?? {};
  const own = [
    i.offerings ? `Sells: ${i.offerings}` : "",
    i.audience ? `Says their customers are: ${i.audience}` : "",
    i.tone ? `Says their brand should sound: ${i.tone}` : "",
    i.notes ? `Other notes in their words: ${i.notes}` : "",
  ].filter(Boolean).join("\n");
  const { research, ...strategy } = s;
  const researchSummary = research ? { status: research.status, market: research.market, culture: research.culture, competitors: research.competitors, claims: research.claims, missing: research.missing } : null;
  return `Business: ${b.name} (${b.industry})\nDescription: ${b.description ?? "Not provided"}${own ? `\nIn the owner's own words:\n${own}` : ""}\nBrand: ${JSON.stringify(p)}\nStrategy: ${JSON.stringify(strategy)}\nPrior research, preserve uncertainty: ${JSON.stringify(researchSummary)}`;
}

/** Leased across workers, with a durable checkpoint after each stage. */
type GenerationStore = GenerationRepository & Pick<PostStore, "getPost"> & Pick<BusinessStore, "getBusiness" | "getProfile"> & Pick<PlanningStore, "getStrategy"> & Pick<LearningStore, "topPosts" | "similarEmbeddings" | "saveEmbedding">;
export function makePostHandler(store: GenerationStore, llm: LLMProvider, embedder?: EmbeddingProvider, collector?: EvidenceCollector) {
  return async (postId: string) => {
    const post = await store.getPost(postId);
    if (!post || !postAllows(post.status, "process_generation")) return;
    if (!(await store.listGenerations(postId)).length) await store.createGeneration(postId, "", []);
    const owner = randomUUID();
    let run = await store.claimGeneration(postId, owner);
    if (!run) return;
    let lost = false;
    const heartbeat = setInterval(() => {
      void store.renewGeneration(run!.id, owner).then((ok) => { if (!ok) lost = true; }, () => { lost = true; });
    }, 15_000);
    const save = async (next: GenerationRun, patch?: PostPatch) => {
      if (lost || !(await store.saveGeneration(next, owner, patch))) throw new Error("generation lease lost");
      run = structuredClone(next);
    };
    try {
      const b = await store.getBusiness(post.businessId);
      if (!b) throw new Error("missing business context");
      const language = run.language ?? businessLanguage(b);
      const graph = buildPostGraph(withOutputLanguage(llm, language), save, async (r) => {
        const p = await store.getProfile(post.businessId);
        const st = await store.getStrategy(post.businessId);
        if (!b || !p || !st) throw new Error("missing business context");
        let context = brandContext(b, p, st.strategy);
        const top = await store.topPosts(post.businessId, 5);
        if (top.length) {
          context += "\nPast top posts (learn from what worked):";
          for (const t of top) context += `\n- "${t.post.request}" (${t.post.channel ?? "default"}): reach ${t.metrics.reach}, likes ${t.metrics.likes}, comments ${t.metrics.comments}, shares ${t.metrics.shares}${t.metrics.notes ? ` - ${t.metrics.notes}` : ""}`;
        }
        if (embedder) {
          try {
            const vec = await embedder.embed(post.request);
            const similar = (await store.similarEmbeddings(post.businessId, vec, 3)).filter((h) => h.refId !== postId && h.similarity > 0.8);
            const past = await Promise.all(similar.map((h) => store.getPost(h.refId)));
            const topics = past.filter((x) => x?.content).map((x) => `"${x!.request}"`).join(", ");
            if (topics) context += `\nSimilar past posts (do not repeat the same angle): ${topics}`;
          } catch (e) { console.error("similarity lookup failed (post unaffected)", (e as Error).message); }
        }
        const sources = [...r.evidence];
        for (const source of st.strategy.research?.sources ?? []) if (sources.length < 20 && !sources.some(existing => existing.id === source.id || existing.url === source.url)) sources.push(source);
        return { ...r, evidence: sources, requiresHumanReview: st.strategy.research?.status === "provisional", language, context, country: b.country ?? "unknown", request: post.request, channel: post.channel ?? st.strategy.channels[0]!, next: "evidence" as const };
      }, collector);
      const out = (await withBusiness(post.businessId, () => graph.invoke({ run: run! }, { recursionLimit: 40 }))).run!;
      const content = out.drafts.at(-1)!.content;
      const first = out.drafts[0]!.content;
      // The owner's switch decides: leave the draft in review, or approve it so the publisher sends it.
      const autoPublish = b.autoPublish && !out.requiresHumanReview;
      const scheduled = post.publishAt ? {} : { publishAt: new Date().toISOString() };
      await save({ ...out, status: "completed", error: null }, {
        status: autoPublish ? "approved" : "draft_ready", content, error: null, ...(autoPublish ? scheduled : {}),
        firstDraft: JSON.stringify(first) !== JSON.stringify(content) ? first : null,
        personaNotes: out.rounds.flatMap((round) => round.reviews.map((n) => ({ persona: `${n.persona} (round ${round.round})`, opinion: n.opinion }))),
      });
      if (embedder) {
        try { await store.saveEmbedding(post.businessId, "post", postId, await embedder.embed(`${post.request}\n${content.headline}`)); }
        catch (e) { console.error("embedding failed (post unaffected)", (e as Error).message); }
      }
    } catch (e) {
      if (!lost) await store.saveGeneration({ ...run, status: "failed", error: (e as Error).message.slice(0, 300) }, owner, { status: "failed", error: (e as Error).message.slice(0, 300) });
      throw e;
    } finally { clearInterval(heartbeat); }
  };
}
