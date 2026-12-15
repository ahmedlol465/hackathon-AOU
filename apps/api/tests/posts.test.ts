import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { MockProvider, type LlmMessage } from "../src/providers/llm.js";
import { makePostHandler } from "../src/modules/posts/ai/handler.js";
import { MockImageProvider } from "../src/providers/images.js";
import { InlineQueue } from "../src/jobs/post-queue.js";
import { MemoryStore } from "../src/storage/index.js";
import { postReply, testPersonas } from "./support/post-replies.js";
import { recoverGenerations } from "../src/modules/posts/ai/generation/recovery.js";
import { ATTEMPTS_ERROR, LEASE_MS, MAX_GENERATION_ATTEMPTS, STALLED_ERROR, STALLED_MS } from "../src/modules/posts/ai/generation/repository.js";
import type { EvidenceCollector } from "../src/modules/posts/ai/generation/evidence.js";
import { dropUnsupportedCitations, unsupportedCitations, unsupportedNumbers, unsupportedQuantities } from "../src/modules/posts/ai/generation/numbers.js";
import { mergeDomains, validDomain } from "../src/modules/posts/ai/generation/evidence.js";
import { hookIntoBody } from "../src/modules/posts/ai/generation/graph.js";
import { fitToChannel, postLength } from "@aou/shared";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };
const strat = { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["reach"] };
const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup of coffee" };
const good = (m: LlmMessage[]) => postReply(m, content);
const evidence = [{ id: "source-1", url: "https://example.com/reviews", observedAt: "2026-12-01T00:00:00.000Z", observation: "Several reviews ask about quiet seating for study." }];

async function setup(llmFn = good, approved = true, collector?: EvidenceCollector) {
  const store = new MemoryStore();
  const llm = new MockProvider(llmFn);
  const queue = new InlineQueue();
  const handler = makePostHandler(store, llm, undefined, collector);
  queue.setHandler(handler);
  const app = createApp({ store, config: cfg, llm, queue, images: new MockImageProvider() });
  const reg = (email: string) => request(app).post("/auth/register").send({ email, password: "password123", name: "N" });
  const a = { authorization: `Bearer ${(await reg("a@x.com")).body.token}` };
  const b = { authorization: `Bearer ${(await reg("b@x.com")).body.token}` };
  const biz = (await request(app).post("/businesses").set(a).send({ country: "EG", description: "A neighbourhood business serving local customers.", name: "Cafe", industry: "food" })).body;
  await store.saveProfile(biz.id, { summary: "s", audience: "a", tone: ["x"], valueProps: ["v"], competitors: [], goals: ["g"], colors: [] });
  await store.saveStrategy(biz.id, strat, approved ? "approved" : "draft");
  const create = () => request(app).post(`/businesses/${biz.id}/posts`).set(a).send({ request: "announce winter menu", channel: "instagram" });
  return { app, a, b, biz, queue, store, handler, llm, create };
}

describe("post generation", () => {
  it("returns a post to drafts when its scheduled time passed long ago, and leaves a fresh one alone", async () => {
    const s = await setup();
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const late = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "Winter menu", publishAt: at(86400000) });
    const soon = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "Fresh pastry", publishAt: at(2 * 3600000) });
    await s.store.updatePost(late.body.id, { status: "approved", publishAt: at(-2 * 3600000) });
    await s.store.updatePost(soon.body.id, { status: "approved", publishAt: at(-5 * 60000) });
    const list = await request(s.app).get(`/businesses/${s.biz.id}/posts`).set(s.a);
    const missed = list.body.find((p: { id: string }) => p.id === late.body.id);
    expect(missed).toMatchObject({ status: "draft_ready", publishAt: null });
    expect(missed.missedAt).toBeTruthy();
    expect(list.body.find((p: { id: string }) => p.id === soon.body.id).publishAt).toBeTruthy();
  });

  it("observes the plan before writing and fills the next open day", async () => {
    const s = await setup();
    await request(s.app).post(`/businesses/${s.biz.id}/calendar/entries`).set(s.a).send({ date: "2027-01-04", channel: "instagram", pillar: "Tips", topic: "Meet the roaster" });
    const seen = await request(s.app).get(`/businesses/${s.biz.id}/posts/observation`).set(s.a);
    expect(seen.body.slot).toMatchObject({ date: "2027-01-04", topic: "Meet the roaster" });
    expect(seen.body.summary).toContain("Next open day in your plan");
    const made = await request(s.app).post(`/businesses/${s.biz.id}/posts/observed`).set(s.a);
    expect(made.status).toBe(202);
    await s.queue.drain();
    expect((await s.store.getPost(made.body.post.id))!.status).toBe("draft_ready");
    const calendar = await request(s.app).get(`/businesses/${s.biz.id}/calendar`).set(s.a);
    expect(calendar.body.find((e: { topic: string }) => e.topic === "Meet the roaster").usedByPostId).toBe(made.body.post.id);
  });

  it("publishes the post it planned on its own only once the switch is on", async () => {
    const s = await setup();
    await s.store.setAutoPublish(s.biz.id, true);
    const made = await request(s.app).post(`/businesses/${s.biz.id}/posts/observed`).set(s.a);
    await s.queue.drain();
    const post = (await s.store.getPost(made.body.post.id))!;
    expect(post.status).toBe("approved");
    expect(post.publishAt).toBeTruthy();
  });

  it("marks the calendar idea a post came from, and refuses an idea from nowhere", async () => {
    const s = await setup();
    const made = await request(s.app).post(`/businesses/${s.biz.id}/calendar/entries`).set(s.a).send({ date: "2027-01-04", channel: "instagram", pillar: "Tips", topic: "Meet the roaster" });
    expect(made.status).toBe(201);
    const created = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "Meet the roaster", entryId: made.body.id });
    expect(created.status).toBe(202);
    const calendar = await request(s.app).get(`/businesses/${s.biz.id}/calendar`).set(s.a);
    expect(calendar.body.find((e: { id: string }) => e.id === made.body.id).usedByPostId).toBe(created.body.id);
    const stranger = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "Meet the roaster", entryId: "7f1f0d9c-0000-4000-8000-000000000000" });
    expect(stranger.body.error).toBe("invalid_input");
  });

  it("keeps 30 minutes between scheduled posts and refuses a time too close to now", async () => {
    const s = await setup();
    const create = (publishAt: string) => request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "New coffee menu", publishAt });
    expect((await create(new Date(Date.now() + 10 * 60000).toISOString())).body.error).toBe("publish_too_soon");
    const first = new Date(Date.now() + 2 * 3600_000).toISOString();
    expect((await create(first)).status).toBe(202);
    expect((await create(new Date(Date.parse(first) + 20 * 60000).toISOString())).body.error).toBe("publish_gap_too_small");
    expect((await create(new Date(Date.parse(first) + 45 * 60000).toISOString())).status).toBe(202);
  });

  it("rejects blank briefs and past or timezone-less schedules before creating work", async () => {
    const s = await setup();
    const create = (data: Record<string, unknown>) => request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send(data);
    expect((await create({ request: "   " })).status).toBe(400);
    for (const publishAt of [new Date(Date.now() - 60000).toISOString(), "2028-01-01", "2028-01-01T12:00:00", "not-a-date"]) {
      expect((await create({ request: "New coffee menu", publishAt })).status).toBe(400);
    }
    expect(await s.store.listPosts(s.biz.id)).toHaveLength(0);
    const publishAt = new Date(Date.now() + 86400000).toISOString();
    const valid = await create({ request: "  New coffee menu  ", publishAt });
    expect(valid.status).toBe(202);
    expect(valid.body).toMatchObject({ request: "New coffee menu", publishAt });
  });
  it("keeps the hook in the body and the label off it when the model writes the same line twice", async () => {
    const duplicated = { ...content, headline: "الفجر ولسه صاحي بتذاكر؟", body: "الفجر ولسه صاحي بتذاكر؟\nإحنا فاتحين لحد آخر الليل.\nعدّي علينا الليلة وخد طبقك." };
    const s = await setup((m) => (m[0]!.content.startsWith("You are a combination editor")
      ? JSON.stringify({ content: duplicated, rationale: "Kept the brief" }) : good(m)));
    const r = await s.create();
    await s.queue.drain();
    const post = (await s.store.getPost(r.body.id))!;
    // The hook stays the first line of the post; the card label becomes the brief.
    expect(post.content!.body.split("\n")[0]).toBe("الفجر ولسه صاحي بتذاكر؟");
    expect(post.content!.headline).toBe("announce winter menu");
    const [run] = await s.store.listGenerations(post.id);
    expect(run!.drafts[0]!.content.headline).toBe("announce winter menu");
  });

  it("tells the writer the approved rules: hook first, one call to action, a length cap", async () => {
    const s = await setup();
    const r = await s.create();
    await s.queue.drain();
    const creative = s.llm.calls.find((c) => c[0]!.content.startsWith("You are a copywriter"))!;
    for (const rule of ["first line is the whole ad", "Exactly one call to action", "at most 6 on Facebook", "Proof beats claims", "No flattery"]) {
      expect(creative[0]!.content).toContain(rule);
    }
    expect((await s.store.getPost(r.body.id))!.status).toBe("draft_ready");
  });

  it("asks the researcher who exactly, what they do instead, what would make them switch, and what cannot be claimed", async () => {
    const s = await setup();
    await s.create();
    await s.queue.drain();
    const research = s.llm.calls.find((c) => c[0]!.content.startsWith("You are a marketing researcher"))!;
    for (const requirement of ["who exactly the buyer is", "what those buyers do today instead", "what would make one of them switch", "what this business cannot claim", "no adoption or market size that was not supplied", "not as a reason to narrow everything to one country"]) {
      expect(research[0]!.content).toContain(requirement);
    }
  });

  it("normalizes a model's single assumption into a list and preserves all three review rounds", async () => {
    const s = await setup((messages) => messages[0]!.content.startsWith("You are an audience strategist")
      ? JSON.stringify(testPersonas.map((persona) => ({ ...persona, assumptions: persona.assumptions[0] }))) : good(messages));
    const response = await s.create();
    await s.queue.drain();
    expect((await s.store.getPost(response.body.id))!.status).toBe("draft_ready");
    const [run] = await s.store.listGenerations(response.body.id);
    expect(run!.audience!.personas[0]!.assumptions).toEqual(testPersonas[0]!.assumptions);
    expect(run!.rounds).toHaveLength(3);
    for (const prefix of ["You are a marketing researcher", "You are a local culture advisor"]) {
      const call = s.llm.calls.find((messages) => messages[0]!.content.startsWith(prefix))!;
      expect(call[1]!.content).toContain(s.biz.description);
    }
  });

  it("asks the model to repair invalid field types before resuming", async () => {
    let attempts = 0;
    const s = await setup((messages) => {
      if (!messages[0]!.content.startsWith("You are an audience strategist")) return good(messages);
      attempts++;
      if (attempts === 1) return JSON.stringify(testPersonas.map((persona) => ({ ...persona, assumptions: { invented: true } })));
      expect(messages.at(-1)!.content).toContain("assumptions");
      expect(messages.at(-1)!.content).toContain("Correct the JSON");
      return JSON.stringify(testPersonas);
    });
    const response = await s.create();
    await s.queue.drain();
    expect(attempts).toBe(2);
    expect((await s.store.getPost(response.body.id))!.status).toBe("draft_ready");
  });
  it("runs independent creative, real synthesis and exactly three complete audience rounds", async () => {
    let combines = 0;
    const s = await setup((m) => m[0]!.content.startsWith("You are a combination editor")
      ? JSON.stringify({ content: { ...content, headline: `Version ${combines++}` }, rationale: "Combined evidence and feedback" }) : good(m));
    const response = await s.create();
    expect(response.status).toBe(202);
    expect(s.llm.calls).toHaveLength(0);
    await s.queue.drain();
    const post = (await s.store.getPost(response.body.id))!;
    expect(post.status).toBe("draft_ready");
    expect(post.content!.headline).toBe("Version 3");
    expect(post.firstDraft!.headline).toBe("Version 0");
    const [run] = await s.store.listGenerations(post.id);
    expect(run!.rounds).toHaveLength(3);
    expect(run!.drafts.map((d) => d.version)).toEqual([0, 1, 2, 3]);
    expect(run!.rounds.map((r) => r.reviews.length)).toEqual([2, 2, 2]);
    const creative = s.llm.calls.find((c) => c[0]!.content.startsWith("You are a copywriter"))!;
    expect(creative[1]!.content).not.toContain("- hook");
    expect(creative[1]!.content).not.toContain("- culture note");
    const reviewers = s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a persona reviewer"));
    expect(reviewers.map((c) => JSON.parse(c[1]!.content).draft.headline)).toEqual(["Version 0", "Version 0", "Version 1", "Version 1", "Version 2", "Version 2"]);
    const before = s.llm.calls.length;
    await s.handler(post.id);
    expect(s.llm.calls).toHaveLength(before);
    expect((await request(s.app).post(`/posts/${post.id}/approve`).set(s.a)).body.status).toBe("approved");
  });

  it("handles an objection from the last persona without advancing past the audience", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are a persona reviewer")
      ? JSON.stringify({ approve: false, opinion: "Clarify the benefit", quote: "Hello", problem: "The headline names the product but not the benefit, so nothing here makes me stop.", scores: { clarity: 2, relevance: 3, trust: 3 } }) : good(m));
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.status).toBe("completed");
    expect(run!.rounds.flatMap((r) => r.reviews)).toHaveLength(6);
    expect(run!.rounds.every((r) => r.reviews.every((x) => x.approve === false))).toBe(true);
  });

  it("stores source cards and a fixed behavioral audience snapshot", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are an audience strategist")
      ? JSON.stringify(testPersonas.map((p) => ({ ...p, evidenceIds: ["source-1"] }))) : good(m));
    const r = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "quiet study corner", evidence });
    await s.queue.drain();
    const history = await request(s.app).get(`/posts/${r.body.id}/generations`).set(s.a);
    expect(history.body[0].audience.evidence).toEqual(evidence);
    expect(history.body[0].audience.basis).toBe("provided_evidence");
    expect(s.llm.calls.filter((c) => c[0]!.content.startsWith("You are an audience strategist"))).toHaveLength(1);
    expect((await request(s.app).get(`/posts/${r.body.id}/generations`).set(s.b)).status).toBe(404);
  });

  it("keeps a citation to a source the run searched and removes one it invented", () => {
    const content = { headline: "h", body: "قهوة بـ 15 جنيه [statista.com]\nالطلب من 7 الصبح [madeupnews.com]", hashtags: [], imagePrompt: "i" };
    const bad = unsupportedCitations(content, ["statista.com", "example.com"]);
    expect(bad).toEqual(["madeupnews.com"]);
    const cleaned = dropUnsupportedCitations(content, bad);
    expect(cleaned.body).toContain("[statista.com]");
    expect(cleaned.body).not.toContain("madeupnews.com");
    expect(cleaned.body.split("\n")[0]).toBe("قهوة بـ 15 جنيه [statista.com]");
  });

  it("lets the researcher name this market's sources while the trusted floor stays underneath", async () => {
    const seen: (string[] | undefined)[] = [];
    const collector = { floor: ["statista.com"], collect: async (_q: string, _e: unknown[], domains?: string[]) => { seen.push(domains); return []; } };
    const s = await setup((m) => m[0]!.content.startsWith("You choose where to look")
      ? JSON.stringify({ domains: ["dailynewsegypt.com", "not a domain", "localhost"] }) : good(m), true, collector);
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(seen[0]).toEqual(["dailynewsegypt.com"]);
    expect(run!.evidenceDomains).toEqual({ floor: ["statista.com"], chosen: ["dailynewsegypt.com"] });
    // The floor is never dropped, and a made-up or local name never reaches the collector.
    expect(mergeDomains(["statista.com"], ["statista.com", "a..b", "10.0.0.1", "localhost"])).toEqual(["statista.com"]);
    expect(validDomain("news.example.co.uk")).toBe(true);
    expect(validDomain("https://example.com/path")).toBe(false);
  });

  it("gives the writer the evidence, with the citation rule and no URL in the post", async () => {
    const s = await setup();
    const r = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "quiet study corner", evidence });
    expect(r.status).toBe(202);
    await s.queue.drain();
    const writer = s.llm.calls.find((call) => call[0]!.content.startsWith("You are a copywriter"))!;
    expect(writer[0]!.content).toContain("[statista.com]");
    expect(writer[0]!.content).toContain("never put a URL in the post");
    const sent = JSON.parse(writer[1]!.content);
    expect(sent.evidence[0]).toMatchObject({ ownerNote: "Several reviews ask about quiet seating for study." });
  });

  it("labels owner notes and extracted page text in every model prompt that receives evidence", async () => {
    const s = await setup();
    const sources = [
      { ...evidence[0]!, observation: "Owner typed this note.", pageContent: "Extracted page words.", pageStatus: "extracted" },
      { ...evidence[0]!, id: "source-2", url: "https://example.com/menu", observation: "Owner typed another note.", pageStatus: "unavailable" },
    ];
    const r = await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "quiet study corner", evidence: sources });
    expect(r.status).toBe(202);
    await s.queue.drain();
    const prefixes = ["You are a marketing researcher", "You are an audience strategist", "You are a persona reviewer", "You are a cultural auditor"];
    const calls = s.llm.calls.filter((call) => prefixes.some((prefix) => call[0]!.content.startsWith(prefix)));
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      const user = call[1]!.content;
      const data = call[0]!.content.startsWith("You are a marketing researcher")
        ? JSON.parse(user.slice(user.indexOf("Supplied evidence: ") + "Supplied evidence: ".length))
        : JSON.parse(user);
      const items = Array.isArray(data) ? data : data.evidence;
      expect(items[0]).toMatchObject({ ownerNote: "Owner typed this note.", pageText: "Extracted page words." });
      expect(items[0]).not.toHaveProperty("observation");
      expect(items[0]).not.toHaveProperty("pageContent");
      expect(items[1]).toMatchObject({ ownerNote: "Owner typed another note.", pageText: "The page could not be read." });
    }
  });

  it("rejects invented evidence references and resumes from the failed stage", async () => {
    let invented = true;
    const s = await setup((m) => m[0]!.content.startsWith("You are an audience strategist") && invented
      ? JSON.stringify(testPersonas.map((p) => ({ ...p, evidenceIds: ["invented"] }))) : good(m));
    const r = await s.create();
    await expect(s.queue.drain()).rejects.toThrow("unknown evidence");
    expect((await s.store.listGenerations(r.body.id))[0]!.next).toBe("audience");
    invented = false;
    expect((await request(s.app).post(`/posts/${r.body.id}/retry`).set(s.a)).status).toBe(202);
    await s.queue.drain();
    expect(s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a marketing researcher"))).toHaveLength(1);
    expect((await s.store.getPost(r.body.id))!.status).toBe("draft_ready");
  });

  it("records malformed reviews as incomplete, never as approvals", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are a persona reviewer") ? "broken" : good(m));
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.rounds.every((r) => r.reviews.every((x) => x.status === "incomplete" && x.approve === null))).toBe(true);
    expect(run!.drafts).toHaveLength(4);
  });

  it("holds the post when the final round still objects instead of calling it ready", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are a persona reviewer")
      ? JSON.stringify({ approve: false, opinion: "Not convinced", quote: "Hello", problem: "The promise never says what the coffee costs.", scores: { clarity: 2, relevance: 3, trust: 2 } })
      : good(m));
    const r = await s.create(); await s.queue.drain();
    const post = (await s.store.getPost(r.body.id))!;
    const [run] = await s.store.listGenerations(post.id);
    expect(run!.held?.objections).toHaveLength(2);
    expect(run!.held!.objections[0]).toMatchObject({ quote: "Hello" });
    expect(run!.held!.reason).toContain("still objects");
    expect(post.status).toBe("draft_ready");
  });

  it("does not hold a post the final round approved", async () => {
    const s = await setup();
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.held).toBeUndefined();
  });

  it("leaves a rate-limited run recoverable instead of a dead row", async () => {
    let limited = true;
    const s = await setup((m) => {
      if (limited) throw Object.assign(new Error("LLM request failed: 429 (provider rate limit)"), { retryable: true });
      return good(m);
    });
    const r = await s.create();
    await expect(s.queue.drain()).rejects.toThrow("429");
    const post = (await s.store.getPost(r.body.id))!;
    const [run] = await s.store.listGenerations(post.id);
    // Not failed: the run waits as queued, so the queue and the recovery sweep can pick it up again.
    expect(post.status).not.toBe("failed");
    expect(run!.status).toBe("queued");
    expect(run!.error).toContain("429");
    limited = false;
    await s.queue.enqueue(post.id);
    await s.queue.drain();
    expect((await s.store.getPost(r.body.id))!.status).toBe("draft_ready");
  });

  it("still fails a run that is broken rather than rate limited", async () => {
    const s = await setup(() => { throw new Error("LLM request failed: 400 (bad request)"); });
    const r = await s.create();
    await expect(s.queue.drain()).rejects.toThrow("400");
    expect((await s.store.getPost(r.body.id))!.status).toBe("failed");
  });

  it("stores a tag with its hash, whether the model or the owner typed it", async () => {
    const s = await setup();
    const r = await s.create(); await s.queue.drain();
    const saved = await request(s.app).put(`/posts/${r.body.id}/content`).set(s.a)
      .send({ headline: "Morning coffee", body: "Come by", hashtags: ["coffee", "#cairo"], imagePrompt: "a cup" });
    expect(saved.status).toBe(200);
    expect(saved.body.content.hashtags).toEqual(["#coffee", "#cairo"]);
  });

  it("moves a hook stranded in the label into the first line of the body", () => {
    const stranded = { headline: "قهوة على مزاجك في 3 دقايق بس وانت ماشي", body: "بنعمل قهوة حلوة\nتعالى الصبح", hashtags: [], imagePrompt: "a cup" };
    const fixed = hookIntoBody(stranded, "announce the morning coffee");
    expect(fixed.body.split("\n")[0]).toBe("قهوة على مزاجك في 3 دقايق بس وانت ماشي");
    expect(fixed.headline).toBe("announce the morning coffee");
    // A label that is not the hook, and a body that already opens on it, are left alone.
    const fine = { headline: "morning coffee", body: "قهوة في 3 دقايق\nتعالى الصبح", hashtags: [], imagePrompt: "a cup" };
    expect(hookIntoBody(fine, "announce the morning coffee")).toEqual(fine);
  });

  it("counts a link as 23 characters on X and makes an over-long post fit without losing the hook or the ask", () => {
    const body = ["قهوة في 3 دقايق بس", "سطر تاني طويل ".repeat(8).trim(), "سطر تالت طويل ".repeat(8).trim(), "تعالى الصبح واطلب واحدة"];
    const content = { headline: "h", body: body.join("\n"), hashtags: ["#coffee", "#cairo"], imagePrompt: "i" };
    expect(postLength({ body: "https://example.com/anything", hashtags: [] }, "x")).toBe(23);
    const fitted = fitToChannel(content, "x");
    expect(postLength(fitted, "x")).toBeLessThanOrEqual(280);
    expect(fitted.hashtags.length).toBeLessThan(2);
    expect(fitted.body.split("\n")[0]).toBe(body[0]);
    expect(fitted.body.split("\n").at(-1)).toBe(body[3]);
    // Another channel keeps the tags it can afford.
    expect(fitToChannel(content, "linkedin").hashtags).toEqual(["#coffee", "#cairo"]);
  });

  it("counts a number the owner never gave as unsupported, in any digit script", () => {
    const facts = "Delivers within 1 hour. Serves 20 tables.";
    expect(unsupportedNumbers({ headline: "٢ ساعات فقط", body: "20 table" }, facts)).toEqual(["٢"]);
    expect(unsupportedNumbers({ headline: "1 hour", body: "20 tables" }, facts)).toEqual([]);
    expect(unsupportedNumbers({ headline: "2.0 hours", body: "x" }, "2 hours")).toEqual([]);
  });

  it("catches a quantity written in words, which no digit check can see", () => {
    // The defect this exists for: a two-hour video promised against a one-hour ceiling.
    expect(unsupportedQuantities({ headline: "لو الفيديو بتاعك ساعتين", body: "خليها ساعة واحدة" }, "الفيديو لازم يبقى ساعة واحدة")).toEqual(["ساعتين"]);
    expect(unsupportedQuantities({ headline: "two hours of work", body: "" }, "the video must be 1 hour")).toEqual(["two hours"]);
    expect(unsupportedQuantities({ headline: "ساعتين", body: "" }, "الفيديو ساعتين بالكتير")).toEqual([]);
    expect(unsupportedQuantities({ headline: "خمسة", body: "" }, "no facts")).toEqual([]);
    expect(unsupportedQuantities({ headline: "تلات أيام", body: "" }, "بنشتغل 3 أيام")).toEqual([]);
    // A number of something else in the facts does not license the claim.
    expect(unsupportedQuantities({ headline: "ساعتين", body: "" }, "عندنا 2 طرابيزات")).toEqual(["ساعتين"]);
  });

  it("rewrites a post that states a number the business facts never mention", async () => {
    const invented = { headline: "Delivery in 47 minutes", body: "Order now", hashtags: ["#a"], imagePrompt: "a cup" };
    const s = await setup((m) => {
      if (m[0]!.content.startsWith("You are the fact checker")) return JSON.stringify({ headline: "Delivery, fast", body: "Order now", hashtags: ["#a"], imagePrompt: "a cup" });
      return postReply(m, m[0]!.content.startsWith("You are a combination editor") || m[0]!.content.startsWith("You are the writer") ? invented : content);
    });
    const r = await s.create(); await s.queue.drain();
    const post = (await s.store.getPost(r.body.id))!;
    expect(post.status).toBe("draft_ready");
    expect(post.content!.body).not.toContain("47");
    const check = s.llm.calls.find((c) => c[0]!.content.startsWith("You are the fact checker"));
    expect(check![0]!.content).toContain("47");
  });

  it("drops the claim instead of failing when the rewrite keeps the number", async () => {
    const invented = { headline: "Delivery in 47 minutes", body: "Order now.\nWe are open late.", hashtags: ["#a"], imagePrompt: "a cup" };
    const s = await setup((m) => m[0]!.content.startsWith("You are the fact checker") ? JSON.stringify(invented) : postReply(m, m[0]!.content.startsWith("You are a combination editor") || m[0]!.content.startsWith("You are the writer") ? invented : content));
    const r = await s.create(); await s.queue.drain();
    const post = (await s.store.getPost(r.body.id))!;
    // The post is never blocked and never promises something the business cannot do.
    expect(post.status).toBe("draft_ready");
    expect(post.content!.body).toBe("Order now.\nWe are open late.");
    expect(post.content!.headline).not.toContain("47");
    expect(post.content!.headline).toBe("announce winter menu");
  });

  it("throws out an objection that quotes no line, and top marks handed out with nothing to fix", async () => {
    const s = await setup((m) => {
      if (!m[0]!.content.startsWith("You are a persona reviewer")) return good(m);
      const persona = JSON.parse(m[1]!.content).persona.name as string;
      // Sara objects to a line she does not quote; Omar gives three perfect scores and says nothing about what could fail.
      return persona === "Sara"
        ? JSON.stringify({ approve: false, opinion: "It does not land for me", quote: "a line that is not in the post", problem: "The promise is vague.", scores: { clarity: 2, relevance: 2, trust: 2 } })
        : JSON.stringify({ approve: true, opinion: "Good", quote: "Hello", problem: "", scores: { clarity: 5, relevance: 5, trust: 5 } });
    });
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.rounds.every((r) => r.reviews.every((x) => x.status === "incomplete" && x.approve === null))).toBe(true);
    expect(run!.rounds.every((r) => r.reviews.every((x) => !x.quote))).toBe(true);
  });

  it("counts the rounds where every reviewer gave the top mark in all three scores", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are a persona reviewer")
      ? JSON.stringify({ approve: true, opinion: "Fine", quote: "Hello", problem: "Nothing would make this fail for me.", scores: { clarity: 5, relevance: 5, trust: 5 } })
      : good(m));
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.rounds.every((r) => r.diagnostics!.topMarkReviews === 2)).toBe(true);
  });

  it("audits persona cards and each round, forwards findings and retains exactly three rounds", async () => {
    const s = await setup((m) => {
      if (m[0]!.content.startsWith("You are a cultural auditor")) {
        const input = JSON.parse(m[1]!.content);
        return JSON.stringify({ findings: [{ persona: "Sara", category: input.reviews ? "persona_drift" : "unsupported_inference", severity: "warning", detail: "Avoid assuming a preference without evidence" }],
          consistency: (input.reviews ?? []).filter((r: { status: string }) => r.status === "complete").map((r: { persona: string }) => ({ persona: r.persona, consistent: r.persona !== "Sara", reason: "Compared the review with the fixed goal" })) });
      }
      return good(m);
    });
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.audience!.culturalAudit!.findings).toHaveLength(1);
    expect(run!.rounds).toHaveLength(3); expect(run!.drafts).toHaveLength(4);
    expect(run!.rounds.every((r) => r.diagnostics!.consistencyRate === 0.5)).toBe(true);
    const reviews = s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a persona reviewer"));
    expect(reviews.map((c) => JSON.parse(c[1]!.content).persona)).toEqual([...testPersonas, ...testPersonas, ...testPersonas]);
    const editor = s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a combination editor")).at(-1)!;
    expect(JSON.parse(editor[1]!.content).reviewAudit.findings[0].category).toBe("persona_drift");
    expect(s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a cultural auditor"))).toHaveLength(4);
  });

  it("labels failed cultural audits as unavailable rather than declaring clearance", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are a cultural auditor") ? "broken" : good(m));
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.status).toBe("completed");
    expect(run!.audience!.culturalAudit!.status).toBe("incomplete");
    expect(run!.rounds.every((r) => r.culturalAudit!.status === "incomplete" && r.diagnostics!.consistencyRate === null)).toBe(true);
  });

  it("collects bounded sources before market analysis and keeps retrieval provenance", async () => {
    const automatic = { ...evidence[0]!, id: "auto-source", origin: "search_excerpt" as const, retrievedAt: evidence[0]!.observedAt };
    let searches = 0;
    const s = await setup((m) => m[0]!.content.startsWith("You are an audience strategist")
      ? JSON.stringify(testPersonas.map((p) => ({ ...p, evidenceIds: ["auto-source"] }))) : good(m), true, { collect: async () => { searches++; return [automatic]; } });
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.evidenceCollection).toMatchObject({ status: "collected", added: 1 });
    expect(run!.audience!.evidence).toEqual([automatic]);
    // The domain question comes first now; the strategist is the prompt that must see the collected source.
    const strategist = s.llm.calls.find((c) => c[0]!.content.startsWith("You are an audience strategist"))!;
    expect(strategist[1]!.content).toContain("auto-source");
    await s.handler(r.body.id); expect(searches).toBe(1);
  });

  it("continues explicitly as hypotheses when automatic sources fail", async () => {
    const s = await setup(good, true, { collect: async () => { throw new Error("provider down"); } });
    const r = await s.create(); await s.queue.drain();
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.evidenceCollection!.status).toBe("failed");
    expect(run!.evidence).toEqual([]); expect(run!.audience!.basis).toBe("hypothesis");
    expect(run!.rounds).toHaveLength(3);
  });

  it("fails on malformed synthesis and does not silently accept it", async () => {
    const s = await setup((m) => m[0]!.content.startsWith("You are a combination editor") ? '{"conflict":false}' : good(m));
    const r = await s.create();
    await expect(s.queue.drain()).rejects.toThrow("Invalid agent output");
    expect((await s.store.getPost(r.body.id))!.status).toBe("failed");
    expect((await s.store.listGenerations(r.body.id))[0]!.drafts).toHaveLength(0);
  });

  it("regenerates with user feedback, preserves prior versions, rejects concurrent regenerations", async () => {
    const s = await setup(); const r = await s.create(); await s.queue.drain();
    const before = (await s.store.listGenerations(r.body.id))[0]!;
    expect((await request(s.app).post(`/posts/${r.body.id}/regenerate`).set(s.a)).status).toBe(400);
    const responses = await Promise.all([1, 2].map(() => request(s.app).post(`/posts/${r.body.id}/regenerate`).set(s.a).send({ feedback: "Make the hook more specific" })));
    expect(responses.map((r) => r.status).sort()).toEqual([202, 409]);
    expect((await s.store.getPost(r.body.id))!.content).toEqual(content);
    await s.queue.drain();
    const runs = await s.store.listGenerations(r.body.id);
    expect(runs).toHaveLength(2); expect(runs[0]).toEqual(before);
    expect(runs[1]!.feedback).toContain("hook more specific");
    expect(s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a copywriter")).at(-1)![1]!.content).toContain("hook more specific");
    await request(s.app).post(`/posts/${r.body.id}/reject`).set(s.a);
    expect((await request(s.app).post(`/posts/${r.body.id}/regenerate`).set(s.a).send({ feedback: "Use a warmer voice" })).status).toBe(202);
  });

  it("resumes failed rounds without repeating already recorded persona verdicts", async () => {
    let broken = true;
    const s = await setup((m) => {
      if (broken && m[0]!.content.startsWith("You are a combination editor") && JSON.parse(m[1]!.content).reviews) return "bad";
      return good(m);
    });
    const r = await s.create();
    await expect(s.queue.drain()).rejects.toThrow("Invalid agent output");
    const partial = (await s.store.listGenerations(r.body.id))[0]!;
    expect(partial.rounds).toHaveLength(1); expect(partial.next).toBe("combine");
    broken = false;
    // Rebuild handler to simulate worker restart; state comes entirely from the repository.
    await makePostHandler(s.store, s.llm)(r.body.id);
    expect(s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a persona reviewer"))).toHaveLength(6);
    expect((await s.store.listGenerations(r.body.id))[0]!.status).toBe("completed");
  });

  it("runs only one worker for concurrent deliveries", async () => {
    const s = await setup(); const r = await s.create();
    await Promise.all([s.handler(r.body.id), s.handler(r.body.id), s.handler(r.body.id)]);
    expect(s.llm.calls.filter((c) => c[0]!.content.startsWith("You are a copywriter"))).toHaveLength(1);
    expect((await s.store.listGenerations(r.body.id))).toHaveLength(1);
  });

  it("recovers a queued run after dispatch failure", async () => {
    const s = await setup();
    const app = createApp({ store: s.store, config: cfg, llm: s.llm, queue: { enqueue: async () => { throw new Error("redis down"); } }, images: new MockImageProvider() });
    const r = await request(app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "recover this post" });
    expect(r.status).toBe(202);
    await recoverGenerations(s.store, s.queue); await s.queue.drain();
    expect((await s.store.getPost(r.body.id))!.status).toBe("draft_ready");
  });

  it("fails a stalled run visibly instead of re-queueing it forever", async () => {
    const s = await setup();
    const app = createApp({ store: s.store, config: cfg, llm: s.llm, queue: { enqueue: async () => { throw new Error("redis down"); } }, images: new MockImageProvider() });
    const r = await request(app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "a run whose process died" });
    expect(r.status).toBe(202);
    expect(await s.store.claimGeneration(r.body.id, "owner-1")).not.toBeNull();
    // The process holding the lease is gone: time passes without a single checkpoint.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + STALLED_MS + 60_000);
      expect(await s.store.failStalledGenerations(STALLED_MS)).toBe(1);
    } finally { vi.useRealTimers(); }
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.status).toBe("failed");
    expect(run!.error).toBe(STALLED_ERROR);
    const post = (await s.store.getPost(r.body.id))!;
    expect(post.status).toBe("failed");
    expect(post.error).toBe(STALLED_ERROR);
    expect(await s.store.recoverableGenerationPosts()).not.toContain(r.body.id);
  });

  it("stops automatic attempts after the cap and keeps the error for a hand retry", async () => {
    const s = await setup();
    const app = createApp({ store: s.store, config: cfg, llm: s.llm, queue: { enqueue: async () => { throw new Error("redis down"); } }, images: new MockImageProvider() });
    const r = await request(app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "a post the provider keeps refusing" });
    expect(r.status).toBe(202);
    // Each claim is one automatic attempt: the process dies before it can checkpoint, and recovery picks it up again.
    const base = Date.now();
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
      vi.useFakeTimers();
      vi.setSystemTime(base + attempt * (LEASE_MS + 1_000));
      expect(await s.store.claimGeneration(r.body.id, `owner-${attempt}`)).not.toBeNull();
      vi.useRealTimers();
    }
    expect(await s.store.failExhaustedGenerations(MAX_GENERATION_ATTEMPTS)).toBe(1);
    const [run] = await s.store.listGenerations(r.body.id);
    expect(run!.status).toBe("failed");
    expect(run!.error).toBe(ATTEMPTS_ERROR);
    expect((await s.store.getPost(r.body.id))!.status).toBe("failed");
    expect(await s.store.recoverableGenerationPosts()).not.toContain(r.body.id);
    // A hand retry starts over with a fresh allowance.
    expect(await s.store.retryGeneration(r.body.id)).toBe(true);
    expect(await s.store.claimGeneration(r.body.id, "owner-hand")).not.toBeNull();
    expect(await s.store.failExhaustedGenerations(MAX_GENERATION_ATTEMPTS)).toBe(0);
  });

  it("does not relabel a failed or empty post as a missed draft", async () => {
    const s = await setup();
    const past = new Date(Date.now() - 3 * 60_000).toISOString();
    const failed = await s.store.createPost(s.biz.id, "failed with no content", null, past);
    await s.store.updatePost(failed.id, { status: "failed", error: "LLM request failed: 429" });
    const missed = await s.store.createPost(s.biz.id, "a real missed draft", null, past);
    await s.store.updatePost(missed.id, { status: "approved", content: { headline: "h", body: "b", hashtags: [], imagePrompt: "i" } });
    expect(await s.store.closeMissedPosts(new Date().toISOString(), s.biz.id)).toBe(1);
    const stillFailed = (await s.store.getPost(failed.id))!;
    expect(stillFailed.status).toBe("failed");
    expect(stillFailed.error).toBe("LLM request failed: 429");
    expect((await s.store.getPost(missed.id))!.status).toBe("draft_ready");
  });

  it("accepts durable work without waiting for Redis to reconnect", async () => {
    const s = await setup();
    const app = createApp({ store: s.store, config: cfg, llm: s.llm, queue: { enqueue: () => new Promise<void>(() => undefined) }, images: new MockImageProvider() });
    const r = await request(app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "queue while offline" }).timeout(2000);
    expect(r.status).toBe(202);
    expect(await s.store.recoverableGenerationPosts()).toContain(r.body.id);
  });

  it("guards channel, ownership, approval, input and history", async () => {
    const un = await setup(good, false);
    expect((await un.create()).body.error).toBe("strategy_not_approved");
    const s = await setup();
    expect((await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.b).send({ request: "foreign business" })).status).toBe(404);
    expect((await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "test", channel: "unknown" })).status).toBe(400);
    expect((await request(s.app).post(`/businesses/${s.biz.id}/posts`).set(s.a).send({ request: "test", evidence: [evidence[0], evidence[0]] })).status).toBe(400);
    await s.store.saveStrategy(s.biz.id, { ...strat, channels: ["Instagram"] }, "approved");
    const r = await s.create(); expect(r.body.channel).toBe("Instagram");
    expect((await request(s.app).post(`/posts/${r.body.id}/approve`).set(s.a)).status).toBe(409);
    await s.queue.drain();
    const edited = { ...content, headline: "Edited" };
    expect((await request(s.app).put(`/posts/${r.body.id}/content`).set(s.a).send(edited)).status).toBe(200);
    expect((await request(s.app).put(`/posts/${r.body.id}/content`).set(s.b).send(edited)).status).toBe(404);
    expect((await request(s.app).put(`/posts/${r.body.id}/content`).set(s.a).send({ headline: "x" })).status).toBe(400);
    await request(s.app).post(`/posts/${r.body.id}/approve`).set(s.a);
    expect((await request(s.app).put(`/posts/${r.body.id}/content`).set(s.a).send(edited)).status).toBe(409);
    expect((await request(s.app).post(`/posts/${r.body.id}/regenerate`).set(s.a).send({ feedback: "Another try" })).status).toBe(409);
  });
});
