import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { OpenAICompatibleProvider, MockProvider, type LlmMessage } from "../src/providers/llm.js";
import { MAX_QUESTIONS, MIN_ANSWERS, SCRIPTED_QUESTIONS, nextScriptedQuestion, scriptedField } from "../src/modules/business/ai/interview.js";
import { extractJson } from "../src/lib/parse-json.js";
import { MockImageProvider } from "../src/providers/images.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MemoryStore } from "../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const profileJson = JSON.stringify({ summary: "s", audience: "a", tone: ["warm"], valueProps: ["v"], competitors: [], goals: ["g"], colors: ["red"] });
const isProfileCall = (m: LlmMessage[]) => m[0]?.content.startsWith("Return ONLY");

/** One interview turn, as the model now returns it. */
const turn = (field: string, question: string, anchor = "", done = false) => JSON.stringify({ done, field, anchor, question });
const finished = () => turn("none", "", "", true);

async function setup(provider = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn("audience", "Who do you serve?")))) {
  const app = createApp({ store: new MemoryStore(), config: cfg, llm: provider, queue: new InlineQueue(), images: new MockImageProvider() });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const t1 = (await reg("a@x.com")).body.token as string;
  const t2 = (await reg("b@x.com")).body.token as string;
  const biz = (await request(app).post("/businesses").set("authorization", `Bearer ${t1}`).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  return { app, t1, t2, biz, provider };
}

describe("interview", () => {
  it("stops when the model says the profile is answerable, not after a fixed count", async () => {
    let asked = 0;
    const p = new MockProvider((m) => {
      if (isProfileCall(m)) return profileJson;
      asked += 1;
      return asked >= 3 ? finished() : turn(asked === 1 ? "audience" : "tone", `Question ${asked}?`);
    });
    const { app, t1, biz } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body.question).toBe("Question 1?");
    let r = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "a1" });
    expect(r.body).toMatchObject({ done: false, question: "Question 2?", source: "model" });
    r = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "a2" });
    expect(r.body.done).toBe(true);
    expect(r.body.profile.colors).toEqual(["red"]);
    expect(asked).toBe(3);
    expect((await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "more" })).status).toBe(409);
  });

  it("never gives the model the fixed question list, and gives it the form and the conversation", async () => {
    const seen: string[] = [];
    const p = new MockProvider((m) => {
      if (isProfileCall(m)) return profileJson;
      seen.push(m[0]!.content);
      return turn("tone", "You said latte and croissant - how would you describe the voice?", "latte");
    });
    const { app, t1 } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ description: "A neighbourhood business serving local customers.", name: "Luna", industry: "coffee", country: "EG", intake: { offerings: "latte, croissant", audience: "students" } })).body;
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body.question).toBe("You said latte and croissant - how would you describe the voice?");
    expect(seen[0]).toContain("Sells: latte, croissant");
    expect(seen[0]).toContain("Do NOT ask");
    expect(seen[0]).toContain("weakest");
    expect(seen[0]).not.toContain(SCRIPTED_QUESTIONS[0]);
    await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "I serve flat whites to teachers nearby" });
    expect(seen[1]).toContain("They answered: I serve flat whites to teachers nearby");
  });

  it("refuses a question that is not anchored in the owner's words and falls back to the scripted one", async () => {
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn("audience", "Who is your audience?", "we sell to dentists")));
    const { app, t1, biz } = await setup(p);
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set({ authorization: `Bearer ${t1}` });
    expect(start.body.source).toBe("scripted");
    expect(start.body.question).toBe(SCRIPTED_QUESTIONS[0]);
  });

  it("accepts a question anchored in a phrase the owner used", async () => {
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn("goals", "You mentioned students - what should they do first?", "students")));
    const { app, t1 } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ description: "A cafe for students.", name: "Luna", industry: "coffee", country: "EG", intake: { audience: "students" } })).body;
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body).toMatchObject({ source: "model", question: "You mentioned students - what should they do first?" });
  });

  it("finishes early only after the floor, and asks a scripted question in the meantime", async () => {
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : finished()));
    const { app, t1, biz } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body.question).toBe(SCRIPTED_QUESTIONS[0]);
    await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "a1" });
    const r = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "a2" });
    expect(r.body.done).toBe(true);
  });

  it("ends at the cap or on the scripted set when the model never finishes", async () => {
    const fields = ["tone", "competitors", "goals", "colors"];
    let asked = 0;
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn(fields[asked++ % fields.length]!, "Another question?")));
    const { app, t1, biz } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    let r: request.Response = start;
    for (let i = 0; i < MAX_QUESTIONS && r.body.done !== true; i++) {
      r = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: `a${i}` });
    }
    expect(r.body.done).toBe(true);
    expect(MIN_ANSWERS).toBeLessThan(MAX_QUESTIONS);
  });

  it("refuses a question the sign-up form already answers, whatever the model claims", async () => {
    // The form says what they sell; asking "what do you do" is the bug he reported.
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn("valueProps", "What does Luna do day to day?", "latte")));
    const { app, t1 } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ description: "A neighbourhood coffee shop serving students.", name: "Luna", industry: "coffee", country: "EG", intake: { offerings: "latte, croissant" } })).body;
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body.source).toBe("scripted");
    expect(start.body.question).toBe(SCRIPTED_QUESTIONS[0]);
  });

  it("refuses a question written in a foreign script", async () => {
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn("tone", "تحب نكلم الزباين وעל السوشيال إزاي؟", "زباين")));
    const { app, t1 } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ description: "مطعم كشري في وسط البلد.", name: "كشري التحرير", industry: "food", country: "EG" })).body;
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body.source).toBe("scripted");
  });

  it("refuses to ask the same field twice", async () => {
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : turn("tone", "How should it sound?", "")));
    const { app, t1, biz } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    expect(start.body.source).toBe("model");
    const next = await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "warm and plain" });
    // The second tone question is refused, so the scripted set takes that turn instead of repeating it.
    expect(next.body.source).toBe("scripted");
    expect(next.body.question).not.toBe("How should it sound?");
  });

  it("builds the knowledge graph from the profile when done", async () => {
    const p = new MockProvider((m) => (isProfileCall(m) ? profileJson : finished()));
    const { app, t1 } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const biz = (await request(app).post("/businesses").set(auth).send({ description: "A neighbourhood business serving local customers.", name: "Luna", industry: "coffee", country: "EG", intake: { offerings: "latte, croissant", audience: "students" } })).body;
    expect((await request(app).get(`/businesses/${biz.id}/graph`).set(auth)).status).toBe(404);
    const start = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    for (let i = 0; i < MIN_ANSWERS; i++) await request(app).post(`/interviews/${start.body.sessionId}/answer`).set(auth).send({ answer: "a" });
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

  it("retries bad profile JSON once before giving up", async () => {
    let profileCalls = 0;
    const p = new MockProvider((m) => (isProfileCall(m) ? (profileCalls++ === 0 ? "not json" : profileJson) : finished()));
    const { app, t1, biz } = await setup(p);
    const auth = { authorization: `Bearer ${t1}` };
    const s = await request(app).post(`/businesses/${biz.id}/interview`).set(auth);
    let r: request.Response = s;
    for (let i = 0; i < MIN_ANSWERS; i++) r = await request(app).post(`/interviews/${s.body.sessionId}/answer`).set(auth).send({ answer: "a" });
    expect(r.body.done).toBe(true);
    expect(r.body.source).toBe("model");
  });

  it("never asks a scripted question the sign-up form already answered", () => {
    const b = { id: "b", ownerId: "o", createdAt: "", name: "Cafe", industry: "food", autoPublish: false, description: "A small specialty coffee bar in Cairo.",
      intake: { offerings: "single origin beans", audience: "students", tone: "warm and blunt" } } as never;
    const first = nextScriptedQuestion([], "en", b)!;
    // What they sell, who they serve and how they sound are answered, so the fallback starts at competitors.
    expect(first).toBe(SCRIPTED_QUESTIONS[3]);
    expect(scriptedField(first, "en")).toBe("competitors");
    const asked = [{ role: "assistant" as const, content: first }];
    expect(nextScriptedQuestion(asked, "en", b)).toBe(SCRIPTED_QUESTIONS[4]);
    expect(nextScriptedQuestion([...asked, { role: "assistant", content: SCRIPTED_QUESTIONS[4] }], "en", b)).toBe(SCRIPTED_QUESTIONS[5]);
    expect(nextScriptedQuestion([...asked, { role: "assistant", content: SCRIPTED_QUESTIONS[4] }, { role: "assistant", content: SCRIPTED_QUESTIONS[5] }], "en", b)).toBeNull();
  });

  it("still asks everything when the form was left empty", () => {
    const b = { id: "b", ownerId: "o", createdAt: "", name: "Cafe", industry: "food", autoPublish: false } as never;
    expect(nextScriptedQuestion([], "en", b)).toBe(SCRIPTED_QUESTIONS[0]);
  });

  it("keeps the interview going on the scripted questions when the model fails", async () => {
    const bad = new MockProvider((m) => (isProfileCall(m) ? "nope" : "q"));
    const ctx = await setup(bad);
    const a = { authorization: `Bearer ${ctx.t1}` };
    const s = await request(ctx.app).post(`/businesses/${ctx.biz.id}/interview`).set(a);
    let r: request.Response = await request(ctx.app).post(`/interviews/${s.body.sessionId}/answer`).set(a).send({ answer: "specialty coffee and pastry" });
    // The scripted set skips what the form already answered, so it can finish before six questions.
    for (let i = 1; i < SCRIPTED_QUESTIONS.length && !r.body.done; i++) r = await request(ctx.app).post(`/interviews/${s.body.sessionId}/answer`).set(a).send({ answer: "a" });
    expect(r.status).toBe(200);
    expect(r.body.done).toBe(true);
    expect(r.body.source).toBe("scripted");
    expect(r.body.profile.valueProps.join(" ")).toContain("specialty coffee and pastry");
    expect((await request(ctx.app).get(`/businesses/${ctx.biz.id}/profile`).set(a)).body.audience).toBeTruthy();
    expect((await request(ctx.app).get(`/businesses/${ctx.biz.id}/graph`).set(a)).status).toBe(200);
  });

  it("runs the scripted interview when no model is configured at all", async () => {
    const none = { complete: async () => { throw new Error("LLM_API_KEY not set"); } };
    const ctx = await setup(none as never);
    const r = await request(ctx.app).post(`/businesses/${ctx.biz.id}/interview`).set({ authorization: `Bearer ${ctx.t1}` });
    expect(r.status).toBe(201);
    expect(r.body.source).toBe("scripted");
    expect(r.body.question).toBe(SCRIPTED_QUESTIONS[0]);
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
