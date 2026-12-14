import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider, type LlmMessage } from "../../src/providers/llm.js";
import { makePostHandler } from "../../src/modules/posts/ai/handler.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { MemoryStore } from "../../src/storage/index.js";
import { postReply } from "../support/post-replies.js";

/**
 * The HTTP surface, endpoint by endpoint.
 *
 * `SURFACE` is the contract: every route the API registers must appear here, so a new
 * endpoint cannot ship without a test that calls it. The first test compares this list
 * with the routers the app actually mounts.
 */
const SURFACE = [
  "GET /health",
  "POST /auth/register",
  "POST /auth/login",
  "POST /auth/forgot-password",
  "POST /auth/reset-password",
  "POST /auth/verify-email",
  "GET /auth/me",
  "POST /auth/verify-email/resend",
  "POST /businesses",
  "GET /businesses",
  "POST /businesses/:id/interview",
  "POST /interviews/:sid/answer",
  "GET /businesses/:id/profile",
  "PUT /businesses/:id/profile",
  "GET /businesses/:id/graph",
  "POST /businesses/:id/strategy",
  "GET /businesses/:id/strategy",
  "PUT /businesses/:id/strategy",
  "POST /businesses/:id/strategy/approve",
  "POST /businesses/:id/calendar",
  "GET /businesses/:id/calendar",
  "PUT /businesses/:id/auto-publish",
  "PUT /businesses/:id/country",
  "GET /businesses/:id/posts/observation",
  "POST /businesses/:id/posts/observed",
  "PATCH /calendar/:entryId",
  "DELETE /calendar/:entryId",
  "POST /businesses/:id/calendar/entries",
  "POST /businesses/:id/calendar/approve",
  "POST /businesses/:id/posts",
  "GET /businesses/:id/posts",
  "POST /businesses/:id/sources",
  "GET /posts/:pid",
  "GET /posts/:pid/generations",
  "POST /posts/:pid/approve",
  "POST /posts/:pid/reject",
  "POST /posts/:pid/retry",
  "PUT /posts/:pid/content",
  "POST /posts/:pid/regenerate",
  "POST /posts/:pid/images",
  "GET /posts/:pid/images",
  "GET /images/:iid",
  "POST /images/:iid/approve",
  "POST /images/:iid/reject",
  "POST /posts/:pid/publish",
  "GET /posts/:pid/export",
  "PUT /posts/:pid/metrics",
  "GET /posts/:pid/metrics",
  "GET /businesses/:id/insights",
  "GET /usage",
  "GET /businesses/:id/usage",
  "GET /integrations/meta/start",
  "GET /integrations/meta/pages",
  "POST /integrations/meta/connections",
  "DELETE /integrations/meta/connections/:cid",
  "GET /businesses/:id/integrations",
  "GET /integrations/meta/callback",
  "GET /public/images/:iid",
  "GET /internal/sweep",
];

/** Public by design: health, the two ways to get a token, signed image links, and the cron hook (shared secret, no session). */
const PUBLIC = new Set([
  "GET /health", "POST /auth/register", "POST /auth/login",
  "POST /auth/forgot-password", "POST /auth/reset-password", "POST /auth/verify-email",
  "GET /public/images/:iid",
  "GET /integrations/meta/callback",
  "GET /internal/sweep",
]);

type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle?: { stack?: Layer[] } };

function registered(app: ReturnType<typeof createApp>): string[] {
  const found: string[] = [];
  const walk = (stack: Layer[]) => {
    for (const layer of stack) {
      if (layer.route) for (const method of Object.keys(layer.route.methods)) found.push(`${method.toUpperCase()} ${layer.route.path}`);
      else if (layer.handle?.stack) walk(layer.handle.stack);
    }
  };
  walk((app as unknown as { _router: { stack: Layer[] } })._router.stack);
  return found.sort();
}

const profile = { summary: "Cozy cafe", audience: "Students", tone: ["warm"], valueProps: ["Fresh"], competitors: [], goals: ["Grow"], colors: ["#7b4a2d"] };
const strategy = { positioning: "Cozy spot", pillars: [{ name: "Beans", description: "Where the coffee comes from" }], channels: ["instagram", "facebook"], postsPerWeek: 2, kpis: ["reach"] };
const entries = [{ day: 0, channel: "instagram", pillar: "Beans", topic: "Meet the roaster" }, { day: 3, channel: "instagram", pillar: "Beans", topic: "Latte art" }];
const content = { headline: "Warm winter", body: "Come in from the cold.", hashtags: ["#cozy"], imagePrompt: "a latte" };
let questions = 0;
const llm = new MockProvider((m: LlmMessage[]) => {
  const system = m[0]?.content ?? "";
  if (system.startsWith("Return ONLY a JSON object")) return JSON.stringify(profile);
  if (system.startsWith("You are a marketing strategist")) return JSON.stringify(strategy);
  if (system.startsWith("You plan a social")) return JSON.stringify(entries);
  if (system.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
  if (system.startsWith("You are a marketing researcher") || system.startsWith("You are a local culture advisor") || system.startsWith("You are a copywriter")) return postReply(m, content);
  if (system.startsWith("You are an audience strategist") || system.startsWith("You are a persona reviewer") || system.startsWith("You are a combination editor") || system.startsWith("You are a cultural auditor")) return postReply(m, content);
  // The adaptive interview: one turn at a time, a different field each time, finished when the
  // profile is answerable. Three questions is enough for this scripted business.
  const asked = ++questions;
  const fields = ["tone", "competitors", "goals", "colors"];
  return JSON.stringify(asked > 3 ? { done: true, field: "none", anchor: "", question: "" } : { done: false, field: fields[asked - 1]!, anchor: "", question: `Question ${asked}?` });
});

const cfg = { port: 0, jwtSecret: "test-secret-test-secret" };

async function boot() {
  const store = new MemoryStore();
  const queue = new InlineQueue();
  queue.setHandler(makePostHandler(store, llm));
  const app = createApp({ store, config: cfg, llm, queue, images: new MockImageProvider() });
  return { app, queue };
}

describe("http surface", () => {
  it("matches the routers the app mounts, so no endpoint is untested", async () => {
    const { app } = await boot();
    expect(registered(app)).toEqual([...SURFACE].sort());
  });

  it("rejects an anonymous request on every protected route", async () => {
    const { app } = await boot();
    const uuid = "11111111-1111-4111-8111-111111111111";
    const anonymous = SURFACE.filter((route) => !PUBLIC.has(route));
    expect(anonymous).toHaveLength(SURFACE.length - PUBLIC.size);

    for (const route of anonymous) {
      const [method, raw] = route.split(" ") as [string, string];
      const path = raw.replace(/:(id|pid|iid|sid|entryId|cid)/g, uuid);
      const res = await (request(app) as unknown as Record<string, (p: string) => request.Test>)[method.toLowerCase()]!(path);
      expect({ route, status: res.status }).toEqual({ route, status: 401 });
    }
  });

  it("serves the whole product journey over HTTP", async () => {
    const { app, queue } = await boot();
    const call = request(app);
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });

    // health and accounts
    expect((await call.get("/health")).body).toEqual({ status: "ok" });
    const registered1 = await call.post("/auth/register").send({ email: "owner@x.com", password: "password123", name: "Owner" });
    expect(registered1.status).toBe(201);
    const token = registered1.body.token as string;
    expect((await call.post("/auth/login").send({ email: "owner@x.com", password: "password123" })).status).toBe(200);

    // business registration and the interview
    const created = await call.post("/businesses").set(auth(token)).send({ name: "Cafe Luna", industry: "coffee", country: "EG", description: "Specialty coffee and a quiet corner for students.", intake: { offerings: "specialty coffee" } });
    expect(created.status).toBe(201);
    const bizId = created.body.id as string;
    expect((await call.get("/businesses").set(auth(token))).body).toHaveLength(1);

    const interview = await call.post(`/businesses/${bizId}/interview`).set(auth(token));
    expect(interview.status).toBe(201);
    const sessionId = interview.body.sessionId as string;
    expect(interview.body.question).toBe("Question 1?");
    let answer = await call.post(`/interviews/${sessionId}/answer`).set(auth(token)).send({ answer: "first" });
    for (let i = 2; i <= 3; i++) answer = await call.post(`/interviews/${sessionId}/answer`).set(auth(token)).send({ answer: `answer ${i}` });
    expect(answer.status).toBe(200);
    expect(answer.body.done).toBe(true);
    expect(answer.body.profile.summary).toBe("Cozy cafe");

    expect((await call.get(`/businesses/${bizId}/profile`).set(auth(token))).body).toMatchObject({ audience: "Students" });
    const graph = await call.get(`/businesses/${bizId}/graph`).set(auth(token));
    expect(graph.status).toBe(200);
    expect(graph.body.nodes[0]).toMatchObject({ type: "business" });

    // strategy and calendar
    expect((await call.post(`/businesses/${bizId}/strategy`).set(auth(token))).status).toBe(201);
    expect((await call.get(`/businesses/${bizId}/strategy`).set(auth(token))).body.status).toBe("draft");
    expect((await call.post(`/businesses/${bizId}/strategy/approve`).set(auth(token))).body.status).toBe("approved");

    const calendar = await call.post(`/businesses/${bizId}/calendar`).set(auth(token)).send({ startDate: "2026-12-07", weeks: 2 });
    expect(calendar.status).toBe(201);
    const entryId = calendar.body[0].id as string;
    expect((await call.get(`/businesses/${bizId}/calendar`).set(auth(token))).body).toHaveLength(2);

    const patched = await call.patch(`/calendar/${entryId}`).set(auth(token)).send({ topic: "Meet our head roaster" });
    expect(patched.status).toBe(200);
    expect(patched.body.topic).toBe("Meet our head roaster");
    expect((await call.post(`/businesses/${bizId}/calendar/approve`).set(auth(token))).body).toEqual({ approved: 2 });

    // a post, generated by the queue
    const queued = await call.post(`/businesses/${bizId}/posts`).set(auth(token)).send({ request: "announce winter menu", channel: "instagram" });
    expect(queued.status).toBe(202);
    const postId = queued.body.id as string;
    await queue.drain();

    const list = await call.get(`/businesses/${bizId}/posts`).set(auth(token));
    expect(list.body).toHaveLength(1);
    const detail = await call.get(`/posts/${postId}`).set(auth(token));
    expect(detail.body.status).toBe("draft_ready");
    expect((await call.get(`/posts/${postId}/generations`).set(auth(token))).body[0]).toMatchObject({ status: "completed" });

    // editing content, then images
    const edited = await call.put(`/posts/${postId}/content`).set(auth(token)).send({ ...content, headline: "Warmest winter" });
    expect(edited.status).toBe(200);
    expect(edited.body.content.headline).toBe("Warmest winter");

    const image = await call.post(`/posts/${postId}/images`).set(auth(token));
    expect(image.status).toBe(201);
    const imageId = image.body.id as string;
    expect((await call.get(`/posts/${postId}/images`).set(auth(token))).body).toHaveLength(1);
    const bytes = await call.get(`/images/${imageId}`).set(auth(token));
    expect(bytes.status).toBe(200);
    expect(bytes.headers["content-type"]).toContain("image/jpeg"); // re-encoded on the way in
    expect((await call.post(`/images/${imageId}/approve`).set(auth(token))).body.status).toBe("approved");
    expect((await call.post(`/images/${imageId}/reject`).set(auth(token))).status).toBe(409); // already reviewed

    // review, regenerate, publish, measure
    expect((await call.post(`/posts/${postId}/retry`).set(auth(token))).status).toBe(409); // only a failed run can be retried
    expect((await call.post(`/posts/${postId}/reject`).set(auth(token))).body.status).toBe("rejected");
    expect((await call.post(`/posts/${postId}/regenerate`).set(auth(token)).send({ feedback: "Make the benefit specific" })).status).toBe(202);
    await queue.drain();
    expect((await call.get(`/posts/${postId}`).set(auth(token))).body.status).toBe("draft_ready");
    expect((await call.post(`/posts/${postId}/approve`).set(auth(token))).body.status).toBe("approved");

    const exported = await call.get(`/posts/${postId}/export`).set(auth(token));
    expect(exported.status).toBe(200);
    expect(exported.headers["content-type"]).toContain("zip");

    expect((await call.put(`/posts/${postId}/metrics`).set(auth(token)).send({ reach: 10 })).status).toBe(409); // not published yet
    expect((await call.post(`/posts/${postId}/publish`).set(auth(token))).body.status).toBe("published");
    const saved = await call.put(`/posts/${postId}/metrics`).set(auth(token)).send({ reach: 1200, likes: 80, comments: 4, shares: 2, notes: "Reels outperformed" });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ reach: 1200, likes: 80 });
    expect((await call.get(`/posts/${postId}/metrics`).set(auth(token))).body.reach).toBe(1200);

    const insights = await call.get(`/businesses/${bizId}/insights`).set(auth(token));
    expect(insights.body.measuredPosts).toBe(1);
    expect(insights.body.topPosts[0]).toMatchObject({ postId, request: "announce winter menu" });

    const usage = await call.get("/usage").set(auth(token));
    expect(usage.status).toBe(200);
    expect(usage.body).toMatchObject({ calls: expect.any(Number), byModel: expect.any(Object) });
  }, 30_000);
});
