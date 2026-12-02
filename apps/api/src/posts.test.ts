import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { MockProvider, type LlmMessage } from "./llm.js";
import { makePostHandler } from "./post-agents.js";
import { MockImageProvider } from "./images.js";
import { InlineQueue } from "./queue.js";
import { MemoryStore } from "./store.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["reach"] };
const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup of coffee" };

async function setup(llmFn: (m: LlmMessage[]) => string, approved = true) {
  const store = new MemoryStore();
  const llm = new MockProvider(llmFn);
  const queue = new InlineQueue();
  const handler = makePostHandler(store, llm);
  queue.setHandler(handler);
  const app = createApp(store, cfg, llm, queue, new MockImageProvider());
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ name: "Cafe", industry: "food" })).body;
  await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
  await store.saveStrategy(biz.id, strat, approved ? "approved" : "draft");
  return { app, a, b, biz, queue, store, handler, llm };
}
const good = (m: LlmMessage[]) => {
  const s = m[0]?.content ?? "";
  if (s.startsWith("You are a marketing researcher")) return "- hook";
  if (s.startsWith("You are a local culture advisor")) return "- culture note";
  if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
  return JSON.stringify(content);
};

describe("posts", () => {
  it("request -> queued -> research+write -> draft_ready -> approve", async () => {
    const { app, a, biz, queue, llm } = await setup(good);
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu", channel: "instagram" });
    expect(r.status).toBe(202);
    expect(r.body.status).toBe("queued");
    expect(queue.jobs).toEqual([r.body.id]);
    expect(llm.calls).toHaveLength(0); // nothing runs until the worker does

    await queue.drain();
    const p = (await request(app).get(`/posts/${r.body.id}`).set(a)).body;
    expect(p.status).toBe("draft_ready");
    expect(p.research).toContain("- hook");
    expect(p.research).toContain("- culture note");
    expect(p.research).toContain("not religious or legal advice");
    expect(p.content.headline).toBe("Hello");
    expect(llm.calls[0]?.[1]?.content).toContain("Channel: instagram");
    expect(llm.calls[1]?.[1]?.content).toContain("Market analysis:\n- hook");
    expect(llm.calls[2]?.[1]?.content).toContain("Market analysis:\n- hook");
    expect(llm.calls[3]?.[1]?.content).toContain("Draft:");

    expect((await request(app).post(`/posts/${p.id}/approve`).set(a)).body.status).toBe("approved");
    expect((await request(app).post(`/posts/${p.id}/reject`).set(a)).status).toBe(409);
    expect((await request(app).get(`/businesses/${biz.id}/posts`).set(a)).body).toHaveLength(1);
  });

  it("a combine conflict regenerates the draft, then accepts", async () => {
    let combines = 0, creatives = 0;
    const { app, a, biz, queue, store } = await setup((m: LlmMessage[]) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith("You are a marketing researcher")) return "- hook";
      if (s.startsWith("You are a local culture advisor")) return "- culture note";
      if (s.startsWith("You are a strict marketing editor")) { combines++; return JSON.stringify(combines === 1 ? { conflict: true, issue: "ignores the culture note" } : { conflict: false, issue: "" }); }
      if (s.startsWith("You are an audience strategist")) return "[]";
      if (s.startsWith("You are a copywriter")) creatives++;
      return JSON.stringify(content);
    });
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    await queue.drain();
    const p = await store.getPost(r.body.id);
    expect(p?.status).toBe("draft_ready");
    expect(combines).toBe(2);
    expect(creatives).toBe(2);
  });

  it("a persistent conflict stops after 3 drafts instead of looping", async () => {
    let creatives = 0;
    const { app, a, biz, queue, store } = await setup((m: LlmMessage[]) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith("You are a marketing researcher")) return "- hook";
      if (s.startsWith("You are a local culture advisor")) return "- culture note";
      if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: true, issue: "still conflicting" });
      if (s.startsWith("You are an audience strategist")) return "[]";
      if (s.startsWith("You are a copywriter")) creatives++;
      return JSON.stringify(content);
    });
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    await queue.drain();
    const p = await store.getPost(r.body.id);
    expect(p?.status).toBe("draft_ready");
    expect(creatives).toBe(3);
  });

  it("personas review the combined draft; an objection regenerates it before the next persona", async () => {
    const content2 = { ...content, headline: "Better" };
    let creatives = 0;
    const { app, a, biz, queue, store, llm } = await setup((m: LlmMessage[]) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith("You are a marketing researcher")) return "- hook";
      if (s.startsWith("You are a local culture advisor")) return "- culture note";
      if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
      if (s.startsWith("You are an audience strategist")) return JSON.stringify([{ name: "Sara", segment: "busy student" }, { name: "Omar", segment: "young parent" }]);
      if (s.startsWith("You are a persona reviewer")) {
        return s.includes("Sara") ? JSON.stringify({ approve: false, opinion: "too generic for students" }) : JSON.stringify({ approve: true, opinion: "works for me" });
      }
      creatives++;
      return JSON.stringify(creatives === 1 ? content : content2);
    });
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    await queue.drain();
    const p = await store.getPost(r.body.id);
    expect(p?.status).toBe("draft_ready");
    expect(creatives).toBe(2); // initial draft + regeneration after Sara's objection
    expect(p?.firstDraft?.headline).toBe("Hello"); // combined draft kept for comparison
    expect(p?.content?.headline).toBe("Better"); // user sees the updated one after
    expect(p?.personaNotes).toEqual([
      { persona: "Sara", opinion: "too generic for students" },
      { persona: "Omar", opinion: "works for me" },
    ]);
    // the second persona reviewed the regenerated draft, not the first one
    const omar = llm.calls.find((c) => c[0]?.content.includes("Omar"));
    expect(omar?.[1]?.content).toContain("Better");
  });

  it("personas that all approve leave the draft unchanged (no first draft stored)", async () => {
    const { app, a, biz, queue, store } = await setup((m: LlmMessage[]) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith("You are a marketing researcher")) return "- hook";
      if (s.startsWith("You are a local culture advisor")) return "- culture note";
      if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
      if (s.startsWith("You are an audience strategist")) return JSON.stringify([{ name: "Sara", segment: "busy student" }]);
      if (s.startsWith("You are a persona reviewer")) return JSON.stringify({ approve: true, opinion: "" });
      return JSON.stringify(content);
    });
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    await queue.drain();
    const p = await store.getPost(r.body.id);
    expect(p?.status).toBe("draft_ready");
    expect(p?.firstDraft).toBeNull();
    expect(p?.personaNotes).toEqual([{ persona: "Sara", opinion: "" }]);
  });

  it("a broken strategist or persona never fails the post", async () => {
    const { app, a, biz, queue, store } = await setup((m: LlmMessage[]) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith("You are a marketing researcher")) return "- hook";
      if (s.startsWith("You are a local culture advisor")) return "- culture note";
      if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
      if (s.startsWith("You are an audience strategist")) return "not json at all";
      return JSON.stringify(content);
    });
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    await queue.drain();
    const p = await store.getPost(r.body.id);
    expect(p?.status).toBe("draft_ready");
    expect(p?.firstDraft).toBeNull();
    expect(p?.personaNotes).toBeNull();
  });

  it("edit content updates a ready draft and rejects invalid or mistimed edits", async () => {
    const { app, a, b, biz, queue, store } = await setup(good);
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    const edited = { headline: "Edited headline", body: "Edited body", hashtags: ["#new"], imagePrompt: "edited prompt" };
    expect((await request(app).put(`/posts/${r.body.id}/content`).set(a).send(edited)).status).toBe(409); // not ready yet
    await queue.drain();
    const ok = await request(app).put(`/posts/${r.body.id}/content`).set(a).send(edited);
    expect(ok.status).toBe(200);
    expect(ok.body.content.headline).toBe("Edited headline");
    expect((await store.getPost(r.body.id))?.content).toEqual(edited);
    expect((await request(app).put(`/posts/${r.body.id}/content`).set(a).send({ headline: "x" })).status).toBe(400);
    expect((await request(app).put(`/posts/${r.body.id}/content`).set(b).send(edited)).status).toBe(404);
    await request(app).post(`/posts/${r.body.id}/approve`).set(a);
    expect((await request(app).put(`/posts/${r.body.id}/content`).set(a).send(edited)).status).toBe(409); // approved posts are not editable
  });

  it("regenerate clears the draft and reruns the pipeline; rejected posts too, approved never", async () => {
    let creatives = 0;
    const { app, a, biz, queue, store } = await setup((m: LlmMessage[]) => {
      const s = m[0]?.content ?? "";
      if (s.startsWith("You are a marketing researcher")) return "- hook";
      if (s.startsWith("You are a local culture advisor")) return "- culture note";
      if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
      if (s.startsWith("You are an audience strategist")) return "[]";
      if (s.startsWith("You are a copywriter")) creatives++;
      return JSON.stringify({ ...content, headline: `Take ${creatives}` });
    });
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu" });
    await queue.drain();
    expect((await store.getPost(r.body.id))?.content?.headline).toBe("Take 1");

    const reg = await request(app).post(`/posts/${r.body.id}/regenerate`).set(a);
    expect(reg.status).toBe(202);
    expect(reg.body.status).toBe("queued");
    expect(reg.body.content).toBeNull();
    expect(queue.jobs).toEqual([r.body.id]); // re-enqueued after the reset
    await queue.drain();
    const fresh = await store.getPost(r.body.id);
    expect(fresh?.status).toBe("draft_ready");
    expect(fresh?.content?.headline).toBe("Take 2");
    expect(creatives).toBe(2);

    await request(app).post(`/posts/${r.body.id}/approve`).set(a);
    expect((await request(app).post(`/posts/${r.body.id}/regenerate`).set(a)).status).toBe(409);

    const r2 = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "another post" });
    await queue.drain();
    await request(app).post(`/posts/${r2.body.id}/reject`).set(a);
    expect((await request(app).post(`/posts/${r2.body.id}/regenerate`).set(a)).status).toBe(202);
    await queue.drain();
    expect((await store.getPost(r2.body.id))?.status).toBe("draft_ready");
  });

  it("channel match is case-insensitive and stores the canonical form", async () => {
    const { app, a, biz, store } = await setup(good);
    await store.saveStrategy(biz.id, { ...strat, channels: ["Instagram", "Facebook"] }, "approved");
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "valid one", channel: "instagram" });
    expect(r.status).toBe(202);
    expect(r.body.channel).toBe("Instagram");
    expect((await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "valid one", channel: "tiktok" })).body.error).toBe("unknown_channel");
  });

  it("guards: needs approved strategy, valid channel, owner only", async () => {
    const un = await setup(good, false);
    expect((await request(un.app).post(`/businesses/${un.biz.id}/posts`).set(un.a).send({ request: "something" })).body.error).toBe("strategy_not_approved");
    const { app, a, b, biz, queue } = await setup(good);
    expect((await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "x" })).status).toBe(400);
    expect((await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "valid one", channel: "tiktok" })).body.error).toBe("unknown_channel");
    expect((await request(app).post(`/businesses/${biz.id}/posts`).set(b).send({ request: "valid one" })).status).toBe(404);
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "valid one" });
    expect((await request(app).get(`/posts/${r.body.id}`).set(b)).status).toBe(404);
    expect((await request(app).post(`/posts/${r.body.id}/approve`).set(a)).status).toBe(409); // not ready yet
    expect(queue.jobs).toHaveLength(1);
  });

  it("failure is recorded, retry works, handler is idempotent once done", async () => {
    let broken = true;
    const { app, a, biz, queue, handler, store } = await setup((m) =>
      m[0]?.content.startsWith("You are a marketing researcher") ? "- hook" : broken ? "garbage" : JSON.stringify(content));
    const r = await request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "valid one" });
    await expect(queue.drain()).rejects.toThrow("writer failed");
    const failed = (await request(app).get(`/posts/${r.body.id}`).set(a)).body;
    expect(failed.status).toBe("failed");
    expect(failed.error).toContain("writer failed");
    expect((await request(app).post(`/posts/${r.body.id}/retry`).set(a)).status).toBe(202);
    broken = false;
    await queue.drain();
    expect((await store.getPost(r.body.id))?.status).toBe("draft_ready");
    expect((await request(app).post(`/posts/${r.body.id}/retry`).set(a)).status).toBe(409);
    const before = JSON.stringify(await store.getPost(r.body.id));
    await handler(r.body.id);
    expect(JSON.stringify(await store.getPost(r.body.id))).toBe(before);
  });
});
