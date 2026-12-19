import { randomUUID } from "node:crypto";
import { fitToChannel, postAllows, postContent, type Business, type BrandProfile, type GenerationRun, type Strategy } from "@aou/shared";
import type { EmbeddingProvider } from "../../../providers/embeddings.js";
import type { LLMProvider } from "../../../providers/llm.js";
import { businessLanguage, withOutputLanguage } from "../../../providers/language.js";
import type { BusinessStore, LearningStore, PlanningStore, PostStore } from "../../../storage/index.js";
import { buildPostGraph } from "./generation/graph.js";
import { withBusiness } from "../../../lib/usage-context.js";
import type { GenerationRepository, PostPatch } from "./generation/repository.js";
import type { EvidenceCollector } from "./generation/evidence.js";
import { dropClaims, dropUnsupportedCitations, unsupportedCitations, unsupportedNumbers, unsupportedQuantities } from "./generation/numbers.js";
import { completeJson } from "../../../providers/structured-output.js";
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
  return `Business: ${b.name} (${b.industry})\nDescription: ${b.description ?? "Not provided"}${own ? `\nIn the owner's own words:\n${own}` : ""}\nBrand: ${JSON.stringify(p)}\nStrategy: ${JSON.stringify(s)}`;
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
      const providerRouteStatus = llm.routeStatus?.();
      const snapshot = providerRouteStatus ? { ...next, providerRouteStatus } : next;
      if (lost || !(await store.saveGeneration(snapshot, owner, patch))) throw new Error("generation lease lost");
      run = structuredClone(snapshot);
    };
    try {
      const b = await store.getBusiness(post.businessId);
      if (!b) throw new Error("missing business context");
      const language = run.language ?? businessLanguage(b);
      /** The owner's own words, the only source a number in a post may come from. */
      let facts = "";
      const graph = buildPostGraph(withOutputLanguage(llm, language), save, async (r) => {
        const p = await store.getProfile(post.businessId);
        const st = await store.getStrategy(post.businessId);
        if (!b || !p || !st) throw new Error("missing business context");
        facts = [b.name, b.industry, b.description ?? "", ...Object.values(b.intake ?? {}), JSON.stringify(p), JSON.stringify(st.strategy)].join("\n");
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
        return { ...r, language, context, country: b.country ?? "unknown", request: post.request, channel: post.channel ?? st.strategy.channels[0]!, next: "evidence" as const };
      }, collector);
      const out = (await withBusiness(post.businessId, () => graph.invoke({ run: run! }, { recursionLimit: 40 }))).run!;
      const last = out.drafts.at(-1)!;
      // A number the owner never gave is a claim about their business, so it cannot ship: one repair, then stop.
      const invented = [...unsupportedNumbers(last.content, facts), ...unsupportedQuantities(last.content, facts)];
      if (invented.length) {
        const fixed = await completeJson(withOutputLanguage(llm, language), [
          { role: "system", content: `You are the fact checker for one business. The post below states numbers the owner's own facts never mention: ${invented.join(", ")}. Rewrite the post so it makes the same point without those numbers, or using only numbers the facts support. Do not invent a replacement number and do not add a new claim. Keep the headline, the hook and the single call to action. Return ONLY JSON: headline, body, hashtags (string[]), imagePrompt.\nOwner's facts:\n${facts}` },
          { role: "user", content: JSON.stringify({ headline: last.content.headline, body: last.content.body, hashtags: last.content.hashtags, unsupported: invented }) },
        ], postContent);
        last.content = fixed;
      }
      const left = [...unsupportedNumbers(last.content, facts), ...unsupportedQuantities(last.content, facts)];
      if (left.length) {
        // Still there after the rewrite: drop the claim rather than ship it or block the post.
        const trimmed = dropClaims(last.content, left, post.request);
        if (!trimmed.body.trim()) throw new Error(`A number in this post is not in the business facts: ${left.join(", ")}. Add the fact to the business profile, or retry the post.`);
        last.content = trimmed;
      }
      // A citation must point at a source this run actually searched: a made-up one is worse than none.
      const searched = [...(out.evidenceDomains?.floor ?? []), ...(out.evidenceDomains?.chosen ?? []), ...out.evidence.map((e) => { try { return new URL(e.url).hostname.toLowerCase(); } catch { return ""; } })].filter(Boolean);
      const inventedCitations = unsupportedCitations(out.drafts.at(-1)!.content, searched);
      if (inventedCitations.length) out.drafts[out.drafts.length - 1]!.content = dropUnsupportedCitations(out.drafts.at(-1)!.content, inventedCitations);
      // A post the channel will not accept is a post the owner cannot publish, so it is made to fit.
      const fitted = fitToChannel(out.drafts.at(-1)!.content, post.channel);
      if (JSON.stringify(fitted) !== JSON.stringify(out.drafts.at(-1)!.content)) out.drafts[out.drafts.length - 1]!.content = fitted;
      const content = out.drafts.at(-1)!.content;
      const first = out.drafts[0]!.content;
      // The owner's switch decides: leave the draft in review, or approve it so the publisher sends it.
      const autoPublish = b.autoPublish;
      const scheduled = post.publishAt ? {} : { publishAt: new Date().toISOString() };
      // A review that can never stop a post is theatre: if the last round still objects, the post is held.
      const objections = (out.rounds.at(-1)?.reviews ?? [])
        .filter((r) => r.status === "complete" && r.approve === false)
        .map((r) => ({ persona: r.persona, quote: r.quote ?? "", problem: r.problem ?? r.opinion }));
      const held = objections.length
        ? { reason: `The last review round still objects, from ${objections.map((o) => o.persona).join(" and ")}. The post is held until the objection is answered or you approve it yourself.`, objections }
        : undefined;
      await save({ ...out, status: "completed", error: null, ...(held ? { held } : {}) }, {
        status: held ? "draft_ready" : autoPublish ? "approved" : "draft_ready", content, error: null, ...(autoPublish && !held ? scheduled : {}),
        firstDraft: JSON.stringify(first) !== JSON.stringify(content) ? first : null,
        personaNotes: out.rounds.flatMap((round) => round.reviews.map((n) => ({ persona: `${n.persona} (round ${round.round})`, opinion: n.opinion }))),
      });
      if (embedder) {
        try { await store.saveEmbedding(post.businessId, "post", postId, await embedder.embed(`${post.request}\n${content.headline}`)); }
        catch (e) { console.error("embedding failed (post unaffected)", (e as Error).message); }
      }
    } catch (e) {
      const providerError = e as { status?: number; retryAfterMs?: number; retryable?: boolean; message?: string };
      if (providerError.status === 429) {
        const routeStatus = llm.routeStatus?.() ?? (e as { routes?: GenerationRun["providerRouteStatus"] }).routes;
        const retryAt = new Date(Date.now() + Math.max(1_000, providerError.retryAfterMs ?? 24 * 60 * 60 * 1000)).toISOString();
        const parkedRoutes = routeStatus?.filter((route) => route.status === "parked").map((route) => `${route.id} until ${route.retryAt}`).join(", ");
        const routeDetail = parkedRoutes ? ` Parked routes: ${parkedRoutes}.` : "";
        const message = `All configured AI routes are rate-limited. Retrying after ${retryAt}.${routeDetail} ${(providerError.message ?? "Provider returned 429.")}`.slice(0, 300);
        if (!lost) {
          const deferred = await store.deferGeneration({ ...run, status: "queued", error: message, retryAt, ...(routeStatus ? { providerRouteStatus: routeStatus } : {}) }, owner, { status: "queued", error: message });
          if (deferred) return;
        }
        throw e;
      }
      const message = (e as Error).message.slice(0, 300);
      // Non-quota retryable errors still use the existing queue/backoff. They consume the bounded
      // generation retry budget; only a confirmed all-routes 429 is deferred without a claim cost.
      const retryable = providerError.retryable === true;
      if (!lost) {
        if (retryable) await store.saveGeneration({ ...run, status: "queued", error: message }, owner);
        else await store.saveGeneration({ ...run, status: "failed", error: message }, owner, { status: "failed", error: message });
      }
      throw e;
    } finally { clearInterval(heartbeat); }
  };
}
