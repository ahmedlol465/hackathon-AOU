import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { postContent, type Business, type BrandProfile, type PostContent, type Strategy } from "@aou/shared";
import type { EmbeddingProvider } from "./embeddings.js";
import { extractJson } from "./interview/graph.js";
import type { LLMProvider } from "./llm.js";
import type { Store } from "./store.js";

const State = Annotation.Root({
  context: Annotation<string>(),
  request: Annotation<string>(),
  channel: Annotation<string>(),
  notes: Annotation<string>(),
  content: Annotation<PostContent | null>(),
});

/** Research agent -> writer agent. Each step reports progress through `onStep`. */
export function buildPostGraph(llm: LLMProvider, onStep: (s: "researching" | "writing", research?: string) => Promise<void>) {
  return new StateGraph(State)
    .addNode("researchAgent", async (s) => {
      await onStep("researching");
      const notes = (await llm.complete([
        { role: "system", content: "You are a marketing researcher. Give 4-6 short bullet points: audience angle, timely hooks, what to avoid. No fluff." },
        { role: "user", content: `${s.context}\nChannel: ${s.channel}\nPost request: ${s.request}` },
      ])).trim();
      return { notes };
    })
    .addNode("writerAgent", async (s) => {
      await onStep("writing", s.notes);
      const prompt = [
        { role: "system" as const, content: "You are a copywriter. Return ONLY JSON: headline, body, hashtags (string[]), imagePrompt (a visual description for an image generator, no text in image)." },
        { role: "user" as const, content: `${s.context}\nChannel: ${s.channel}\nRequest: ${s.request}\nResearch:\n${s.notes}` },
      ];
      let err: unknown;
      for (let i = 0; i < 2; i++) {
        try { return { content: postContent.parse(extractJson(await llm.complete(prompt))) }; } catch (e) { err = e; }
      }
      throw new Error(`writer failed: ${(err as Error).message}`);
    })
    .addEdge(START, "researchAgent")
    .addEdge("researchAgent", "writerAgent")
    .addEdge("writerAgent", END)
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
        context, request: post.request,
        channel: post.channel ?? st.strategy.channels[0]!, notes: "", content: null,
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
