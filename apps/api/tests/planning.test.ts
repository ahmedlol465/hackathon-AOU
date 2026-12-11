import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MockProvider, type LlmMessage } from "../src/providers/llm.js";
import { addDays, generateCalendar, generateStrategy } from "../src/modules/planning/ai/generate.js";
import { normalizeChannel } from "@aou/shared";
import { MockImageProvider } from "../src/providers/images.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MemoryStore } from "../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }, { name: "Promo", description: "d" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["reach"] };
const cal = [
  { day: 0, channel: "instagram", pillar: "Tips", topic: "t1" },
  { day: 2, channel: "facebook", pillar: "Promo", topic: "t2" },
  { day: 3, channel: "tiktok", pillar: "Tips", topic: "bad channel" },
  { day: 4, channel: "instagram", pillar: "Nope", topic: "bad pillar" },
  { day: 40, channel: "instagram", pillar: "Tips", topic: "out of window" },
];
const prompts: string[] = [];
const llmFn = (m: LlmMessage[]) => {
  prompts.push(m.map((x) => x.content).join("\n"));
  const sys = m[0]?.content ?? "";
  if (sys.startsWith("You are a marketing strategist")) return JSON.stringify(strat);
  if (sys.startsWith("You plan a social")) return JSON.stringify(cal);
  return "q";
};

async function setup(withProfile = true) {
  const store = new MemoryStore();
  const app = createApp({ store, config: cfg, llm: new MockProvider(llmFn), queue: new InlineQueue(), images: new MockImageProvider() });
  const reg = (e: string) => request(app).post("/auth/register").send({ email: e, password: "password123", name: "N" });
  const t1 = (await reg("a@x.com")).body.token as string;
  const t2 = (await reg("b@x.com")).body.token as string;
  const a = { authorization: `Bearer ${t1}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  if (withProfile) await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
  return { app, a, b: { authorization: `Bearer ${t2}` }, biz, store };
}

describe("strategy + calendar", () => {
  it("full flow: strategy -> approve -> calendar -> edit -> approve", async () => {
    const { app, a, biz } = await setup();
    const sp = `/businesses/${biz.id}/strategy`;
    expect((await request(app).post(`/businesses/${biz.id}/calendar`).set(a).send({ startDate: "2026-12-07" })).body.error).toBe("strategy_not_approved");
    const proposed = await request(app).post(sp).set(a);
    expect(proposed.body.status).toBe("draft");
    expect(proposed.body.strategy.research).toMatchObject({ policyVersion: "adaptive-brand-v1", status: "provisional", sources: [] });
    expect((await request(app).post(sp + "/approve").set(a)).body.status).toBe("approved");
    expect((await request(app).post(sp).set(a)).status).toBe(409);

    const c = await request(app).post(`/businesses/${biz.id}/calendar`).set(a).send({ startDate: "2026-12-07" });
    expect(c.status).toBe(201);
    expect(c.body.map((e: { topic: string }) => e.topic)).toEqual(["t1", "t2"]);
    expect(c.body[0].date).toBe("2026-12-07");
    expect(c.body[1].date).toBe("2026-12-09");

    const id = c.body[0].id as string;
    expect((await request(app).patch(`/calendar/${id}`).set(a).send({ topic: "new" })).body.topic).toBe("new");
    expect((await request(app).patch(`/calendar/${id}`).set(a).send({ channel: "tiktok" })).status).toBe(400);
    expect((await request(app).patch(`/calendar/${id}`).set(a).send({ date: "2026-02-31" })).status).toBe(400);

    expect((await request(app).post(`/businesses/${biz.id}/calendar/approve`).set(a)).body).toEqual({ approved: 2 });
    // The owner can still change a day after approving it.
    expect((await request(app).patch(`/calendar/${id}`).set(a).send({ topic: "late" })).body.topic).toBe("late");
    const added = await request(app).post(`/businesses/${biz.id}/calendar/entries`).set(a).send({ date: "2026-12-11", channel: "facebook", pillar: "Promo", topic: "Added by hand" });
    expect(added.status).toBe(201);
    expect(added.body.status).toBe("approved");
    expect((await request(app).delete(`/calendar/${added.body.id}`).set(a)).body).toEqual({ deleted: true });
    expect((await request(app).post(`/businesses/${biz.id}/calendar/entries`).set(a).send({ date: "2026-12-11", channel: "tiktok", pillar: "Promo", topic: "x" })).status).toBe(400);
    expect((await request(app).post(`/businesses/${biz.id}/calendar`).set(a).send({ startDate: "2026-12-07" })).status).toBe(409);
    expect((await request(app).post(`/businesses/${biz.id}/calendar/approve`).set(a)).status).toBe(409);
  });

  it("lets the owner rewrite the strategy until it is approved", async () => {
    const { app, a, biz } = await setup();
    const path = `/businesses/${biz.id}/strategy`;
    expect((await request(app).put(path).set(a).send(strat)).status).toBe(404);
    await request(app).post(path).set(a);
    const edited = await request(app).put(path).set(a).send({ ...strat, positioning: "The warmest corner in town" });
    expect(edited.status).toBe(200);
    expect((await request(app).get(path).set(a)).body.strategy.positioning).toBe("The warmest corner in town");
    expect((await request(app).put(path).set(a).send({ positioning: "" })).status).toBe(400);
    await request(app).post(path + "/approve").set(a);
    expect((await request(app).put(path).set(a).send(strat)).status).toBe(409);
  });

  it("lets the owner correct the profile until the strategy is approved", async () => {
    const { app, a, biz } = await setup();
    const put = (body: object) => request(app).put(`/businesses/${biz.id}/profile`).set(a).send(body);
    const body = { summary: "s2", audience: "students", tone: ["warm"], valueProps: ["fresh"], competitors: [], goals: ["grow"], colors: [] };
    const ok = await put(body);
    expect(ok.status).toBe(200);
    expect((await request(app).get(`/businesses/${biz.id}/profile`).set(a)).body.audience).toBe("students");
    expect((await put({ summary: "only a summary" })).status).toBe(400);

    await request(app).post(`/businesses/${biz.id}/strategy`).set(a);
    await request(app).post(`/businesses/${biz.id}/strategy/approve`).set(a);
    expect((await put({ ...body, summary: "s3" })).status).toBe(409);
  });

  it("needs a profile first; other users get 404", async () => {
    const { app, a, b, biz } = await setup(false);
    expect((await request(app).post(`/businesses/${biz.id}/strategy`).set(a)).body.error).toBe("interview_required");
    for (const [m, path] of [["post", "/strategy"], ["get", "/strategy"], ["post", "/strategy/approve"], ["get", "/calendar"], ["post", "/calendar/approve"]] as const)
      expect((await request(app)[m](`/businesses/${biz.id}${path}`).set(b)).status).toBe(404);
  });

  it("rejects bad calendar requests", async () => {
    const { app, a, biz } = await setup();
    await request(app).post(`/businesses/${biz.id}/strategy`).set(a);
    await request(app).post(`/businesses/${biz.id}/strategy/approve`).set(a);
    for (const body of [{}, { startDate: "tomorrow" }, { startDate: "2026-13-01" }, { startDate: "2026-12-07", weeks: 9 }])
      expect((await request(app).post(`/businesses/${biz.id}/calendar`).set(a).send(body)).status).toBe(400);
  });

  it("addDays handles month ends and bad dates", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(() => addDays("2026-02-30", 0)).toThrow();
  });
});

describe("channel normalization", () => {
  it("maps free-form LLM channel names to canonical ids", () => {
    expect(normalizeChannel("Instagram Reels/Stories")).toBe("instagram");
    expect(normalizeChannel("Facebook")).toBe("facebook");
    expect(normalizeChannel("TikTok")).toBe("tiktok");
    expect(normalizeChannel("WhatsApp Business")).toBe("whatsapp");
    expect(normalizeChannel("Email newsletter")).toBe("email");
    expect(normalizeChannel("smoke signals")).toBeNull();
  });

  it("generateStrategy normalizes channels, dedupes, drops unknowns", async () => {
    const llm = new MockProvider([JSON.stringify({ ...strat, channels: ["Instagram Reels/Stories", "instagram", "TikTok", "smoke signals"] })]);
    const s = await generateStrategy(llm, { id: "b", ownerId: "u", name: "B", industry: "i", createdAt: "", autoPublish: false }, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
    expect(s.channels).toEqual(["instagram", "tiktok"]);
  });

  it("generateStrategy falls back to instagram+facebook when nothing normalizes", async () => {
    const llm = new MockProvider([JSON.stringify({ ...strat, channels: ["smoke signals"] })]);
    const s = await generateStrategy(llm, { id: "b", ownerId: "u", name: "B", industry: "i", createdAt: "", autoPublish: false }, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
    expect(s.channels).toEqual(["instagram", "facebook"]);
  });

  it("plans the weekly pace from recorded results, and keeps the strategy's rate without them", async () => {
    const seen: string[] = [];
    const llm = new MockProvider((m: LlmMessage[]) => {
      seen.push(m.map((x) => x.content).join("\n"));
      return JSON.stringify([{ day: 0, channel: "instagram", pillar: "Tips", topic: "good" }]);
    });
    const b = { id: "b", ownerId: "u", name: "B", industry: "i", createdAt: "", autoPublish: false };
    await generateCalendar(llm, b, strat, "2026-01-05", 2, '2026-01-05 instagram: "Winter menu" - reach 900, likes 40, comments 5, shares 2');
    expect(seen.at(-1)).toContain("reach 900");
    expect(seen.at(-1)).toContain("Decide how many posts each week");
    await generateCalendar(llm, b, strat, "2026-01-05", 2);
    expect(seen.at(-1)).toContain("About 3 posts per week");
  });

  it("hands the business's recorded results to the calendar planner", async () => {
    const { app, a, biz, store } = await setup();
    const post = await store.createPost(biz.id, "Winter menu", "instagram");
    await store.updatePost(post.id, { status: "published", publishedAt: "2026-12-01T09:00:00.000Z", content: { headline: "Winter menu is here", body: "b", hashtags: [], imagePrompt: "p" } });
    await store.saveMetrics(post.id, biz.id, { reach: 900, likes: 40, comments: 5, shares: 2 });
    prompts.length = 0;
    expect((await request(app).post(`/businesses/${biz.id}/strategy`).set(a)).status).toBe(201);
    expect((await request(app).post(`/businesses/${biz.id}/strategy/approve`).set(a)).status).toBe(200);
    expect((await request(app).post(`/businesses/${biz.id}/calendar`).set(a).send({ startDate: "2026-12-07", weeks: 2 })).status).toBe(201);
    const calendarPrompt = prompts.find((p) => p.includes("You plan a social"));
    expect(calendarPrompt).toContain("reach 900");
    expect(calendarPrompt).toContain("Winter menu is here");
  });

  it("generateCalendar tolerates LLM channel casing/variants", async () => {
    const llm = new MockProvider([JSON.stringify([
      { day: 0, channel: "Instagram Reels", pillar: "Tips", topic: "good" },
      { day: 1, channel: "TikTok", pillar: "Tips", topic: "dropped" },
    ])]);
    const out = await generateCalendar(llm, { id: "b", ownerId: "u", name: "B", industry: "i", createdAt: "", autoPublish: false }, strat, "2026-01-05", 1);
    expect(out.map((e) => [e.channel, e.topic])).toEqual([["instagram", "good"]]);
  });
});
