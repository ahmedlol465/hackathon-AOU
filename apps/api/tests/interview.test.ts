import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { OpenAICompatibleProvider, MockProvider, type LlmMessage } from "../src/providers/llm.js";
import { MAX_QUESTIONS } from "../src/modules/business/ai/interview.js";
import { extractJson } from "../src/lib/parse-json.js";
import { MockImageProvider } from "../src/providers/images.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MemoryStore } from "../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const profileJson = JSON.stringify({ summary: "s", audience: "a", tone: ["warm"], valueProps: ["v"], competitors: [], goals: ["g"], colors: ["red"] });
const isProfileCall = (m: LlmMessage[]) => m[0]?.content.startsWith("Return ONLY");
const llm = () => { let n = 0; return new MockProvider((m) => (isProfileCall(m) ? `Here: ${profileJson}` : `question ${++n}`)); };

async function setup(provider = llm()) {
  const store = new MemoryStore();
  const app = createApp({ store, config: cfg, llm: provider, queue: new InlineQueue(), images: new MockImageProvider() });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const t1 = (await reg("a@x.com")).body.token as string;
  const t2 = (await reg("b@x.com")).body.token as string;
  const biz = (await request(app).post("/businesses").set("authorization", `Bearer ${t1}`).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  return { app, t1, t2, biz, provider, store };
}

describe("interview", () => {
  it("lets an owner correct the profile and rebuilds the graph without another model call", async () => {
    const { app, t1, t2, store, provider } = await setup();
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ name: "Luna", industry: "coffee", country: "EG", description: "Coffee for customers in the neighbourhood.", intake: { audience: "Students", tone: "Formal" } })).body;
    await store.saveProfile(biz.id, { ...JSON.parse(profileJson), source: "guided" });
    const patch = { summary: "Owner corrected summary", audience: "Nearby office workers", tone: ["Friendly"], valueProps: ["Fast pickup"], competitors: [], goals: ["More morning visits"], colors: ["#265d48"] };
    const before = provider.calls.length;
    const result = await request(app).patch(`/businesses/${biz.id}/profile`).set(auth).send(patch);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ...patch, source: "guided", editedByOwner: true });
    expect(provider.calls).toHaveLength(before);
    expect((await request(app).get(`/businesses/${biz.id}/profile`).set(auth)).body.audience).toBe(patch.audience);
    const labels = (await request(app).get(`/businesses/${biz.id}/graph`).set(auth)).body.nodes.map((node: { label: string }) => node.label);
    expect(labels).toContain("Nearby office workers"); expect(labels).toContain("Friendly");
    expect(labels).not.toContain("Students"); expect(labels).not.toContain("Formal");
    expect((await request(app).patch(`/businesses/${biz.id}/profile`).set({ authorization: `Bearer ${t2}` }).send(patch)).status).toBe(404);
    expect((await request(app).patch(`/businesses/${biz.id}/profile`).set(auth).send({ ...patch, source: "ai" })).status).toBe(400);
    expect((await request(app).patch(`/businesses/${biz.id}/profile`).set(auth).send({ ...patch, goals: [] })).status).toBe(400);
  });

  it("rejects profile edits before an interview exists or after workspace strategy creation", async () => {
    const { app, t1, biz, store } = await setup();
    const auth = { authorization: `Bearer ${t1}` }, patch = JSON.parse(profileJson);
    expect((await request(app).patch(`/businesses/${biz.id}/profile`).set(auth).send(patch)).status).toBe(404);
    await store.saveProfile(biz.id, patch);
    await store.saveStrategy(biz.id, { positioning: "Local coffee", pillars: [{ name: "Coffee", description: "Coffee stories" }], channels: ["instagram"], postsPerWeek: 2, kpis: ["Visits"] }, "draft");
    const result = await request(app).patch(`/businesses/${biz.id}/profile`).set(auth).send(patch);
    expect(result.status).toBe(409); expect(result.body.error).toBe("profile_locked");
    expect((await store.getProfile(biz.id))?.editedByOwner).toBeUndefined();
  });

  it("runs MAX_QUESTIONS answers then returns and stores the profile", async () => {
    const { app, t1, biz } = await setup();
    const auth = { authorization: `Bearer ${t1}` };
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.status).toBe(201);
    expect(start.body.question).toBe("question 1");
    for (let i = 1; i < MAX_QUESTIONS; i++) {
      const r = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: `a${i}` });
      expect(r.body).toEqual({ done: false, question: `question ${i + 1}`, mode: "ai" });
    }
    const last = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "last" });
    expect(last.body.done).toBe(true);
    expect(last.body.profile.colors).toEqual(["red"]);
    expect((await request(app).get(`/businesses/${biz.id}/profile`).set(auth)).body.summary).toBe("s");
    expect((await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "more" })).status).toBe(409);
  });

  it("uses the sign-up form in the interview prompt and builds the graph when done", async () => {
    const seen: string[] = [];
    let n = 0;
    const p = new MockProvider((m) => { seen.push(m[0]!.content); return isProfileCall(m) ? profileJson : `question ${++n}`; });
    const { app, t1 } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ description: "A neighbourhood business serving local customers.", name: "Luna", industry: "coffee", country: "EG", intake: { offerings: "latte, croissant", audience: "students" } })).body;
    expect((await request(app).get(`/businesses/${biz.id}/graph`).set(auth)).status).toBe(404);
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(seen[0]).toContain("Sells: latte, croissant");
    expect(seen[0]).toContain("Do NOT ask about anything it answers");
    for (let i = 0; i < MAX_QUESTIONS; i++) await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "a" });
    const g = (await request(app).get(`/businesses/${biz.id}/graph`).set(auth)).body;
    expect(g.nodes.map((x: { label: string }) => x.label)).toEqual(expect.arrayContaining(["Luna", "latte", "croissant", "students", "Egypt"]));
    expect((await request(app).get(`/businesses/${biz.id}/graph`).set({ authorization: "Bearer bad" })).status).toBe(401);
  });

  it("other users cannot touch it; no profile yet is 404", async () => {
    const { app, t1, t2, biz } = await setup();
    const a2 = { authorization: `Bearer ${t2}` };
    expect((await request(app).post(`/businesses/${biz.id}/interview`).set(a2)).status).toBe(404);
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set({ authorization: `Bearer ${t1}` });
    expect((await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(a2).send({ answer: "x" })).status).toBe(404);
    expect((await request(app).get(`/businesses/${biz.id}/profile`).set({ authorization: `Bearer ${t1}` })).status).toBe(404);
    expect((await request(app).get(`/businesses/not-a-uuid/profile`).set(a2)).status).toBe(404);
  });

  it("repairs bad profile JSON, then falls back to an owner-supplied profile if repair fails", async () => {
    let profileCalls = 0;
    const p = new MockProvider((m) => (isProfileCall(m) ? (profileCalls++ === 0 ? "not json" : profileJson) : "q"));
    const { app, t1, biz } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const s = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    let r: request.Response = s;
    for (let i = 0; i < MAX_QUESTIONS; i++) r = await request(app).post(`/interviews/${s.body.sessionId}/answer`).set(auth).send({ answer: "a" });
    expect(r.body.done).toBe(true);

    const bad = new MockProvider((m) => (isProfileCall(m) ? "nope" : "q"));
    const ctx = await setup(bad);
    const a = { authorization: `Bearer ${ctx.t1}` };
    const s2 = await request(ctx.app).post(`/businesses/${ctx.biz.id}/interview`).set(a);
    for (let i = 0; i < MAX_QUESTIONS; i++) r = await request(ctx.app).post(`/interviews/${s2.body.sessionId}/answer`).set(a).send({ answer: "a" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ done: true, mode: "guided", profile: { source: "guided" } });
    expect(r.body.profile.summary).not.toContain("nope");
  });

  it("starts a labeled guided interview when no LLM key is configured", async () => {
    const none = { complete: async () => { throw new Error("LLM_API_KEY not set"); } };
    const ctx = await setup(none as never);
    const r = await request(ctx.app).post(`/businesses/${ctx.biz.id}/interview`).set({ authorization: `Bearer ${ctx.t1}` });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ mode: "guided" });
    expect(r.body.question).toContain("product or service");
  });
});

describe("llm adapter", () => {
  it("calls an OpenAI-compatible endpoint", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ choices: [{ message: { content: "hi" } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = new OpenAICompatibleProvider({ baseUrl: "https://x.test/v1/", apiKey: "k", model: "m" }, fake);
    expect(await p.complete([{ role: "user", content: "yo" }])).toBe("hi");
    expect(seen?.url).toBe("https://x.test/v1/chat/completions");
    expect(JSON.parse(String(seen?.init.body)).model).toBe("m");
    const failing = (async () => new Response("x", { status: 429 })) as unknown as typeof fetch;
    await expect(new OpenAICompatibleProvider({ baseUrl: "https://x.test", apiKey: "k", model: "m" }, failing, () => Promise.resolve()).complete([])).rejects.toThrow("429");
  });
  it("extractJson", () => { expect(extractJson('x {"a":1} y')).toEqual({ a: 1 }); expect(extractJson("ok [1,2] done")).toEqual([1, 2]); expect(() => extractJson("none")).toThrow(); });
});
