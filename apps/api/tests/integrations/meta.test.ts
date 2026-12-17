import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import { metaClientFromEnv } from "../../src/providers/meta-graph.js";
import type { MetaClient, MetaPage } from "../../src/providers/meta-graph.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider } from "../../src/providers/llm.js";
import { MemoryStore } from "../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret", webBaseUrl: "https://app.example.test", oauthBaseUrl: "https://api.example.test", publicMediaBaseUrl: "https://media.example.test" };

class FakeMeta implements MetaClient {
  pages: MetaPage[] = [{ id: "page-1", name: "Cafe Luna", accessToken: "page-token-secret", igUserId: "ig-1", igUsername: "cafeluna" }];
  calls: string[] = [];
  oauthUrl({ state }: { state: string }) { return `https://facebook.example.test/dialog/oauth?state=${encodeURIComponent(state)}`; }
  async exchangeCode(code: string) { this.calls.push(`code:${code}`); if (code !== "good-code") throw new Error("meta 400: bad code"); return "short-token"; }
  async longLived(token: string) { this.calls.push(`long:${token}`); return "long-lived-token"; }
  async listPages(token: string) { this.calls.push(`pages:${token}`); return this.pages; }
}

async function setup(options: { meta?: MetaClient | null } = {}) {
  const store = new MemoryStore();
  const meta = options.meta === undefined ? new FakeMeta() : options.meta;
  const app = createApp({ store, config: cfg, llm: new MockProvider(["unused"]), queue: new InlineQueue(), images: new MockImageProvider(), meta });
  const token = (await request(app).post("/auth/register").send({ email: "a@x.com", password: "password123", name: "A" })).body.token as string;
  const auth = { authorization: `Bearer ${token}` };
  const biz = (await request(app).post("/businesses").set(auth).send({ name: "Cafe Luna", industry: "food", country: "EG", description: "A neighbourhood cafe serving local students." })).body;
  return { app, store, auth, biz, meta: meta as FakeMeta | null };
}

/** Runs the Facebook round trip and returns the page it stored. */
async function connect(app: Awaited<ReturnType<typeof setup>>["app"], auth: Record<string, string>) {
  const start = await request(app).get("/integrations/meta/start").set(auth);
  const state = new URL(start.body.url).searchParams.get("state")!;
  const back = await request(app).get(`/integrations/meta/callback?code=good-code&state=${encodeURIComponent(state)}`);
  expect(back.status).toBe(302);
  const pages = await request(app).get("/integrations/meta/pages").set(auth);
  return { start, back, pages: pages.body as { connectionId: string; pageName: string; igUsername: string | null; businessId: string | null }[] };
}

afterEach(() => vi.unstubAllGlobals());

describe("Meta OAuth callback configuration", () => {
  it("uses OAUTH_BASE_URL and the externally routed API callback path", () => {
    const client = metaClientFromEnv({ META_APP_ID: "app-id", META_APP_SECRET: "app-secret", OAUTH_BASE_URL: "https://sanad.example.test/", PUBLIC_MEDIA_BASE_URL: "https://media.example.test" });
    expect(client).not.toBeNull();
    const oauth = new URL(client!.oauthUrl({ state: "test-state" }));
    expect(oauth.searchParams.get("redirect_uri")).toBe("https://sanad.example.test/api/integrations/meta/callback");
  });

  it("does not use the media URL as an OAuth callback base", () => {
    expect(metaClientFromEnv({ META_APP_ID: "app-id", META_APP_SECRET: "app-secret", PUBLIC_MEDIA_BASE_URL: "https://media.example.test" })).toBeNull();
  });
});

describe("connecting Facebook from inside the app", () => {
  it("starts the Facebook dialog for the signed-in user", async () => {
    const { app, auth } = await setup();
    expect((await request(app).get("/integrations/meta/start")).status).toBe(401);
    const start = await request(app).get("/integrations/meta/start").set(auth);
    expect(start.status).toBe(200);
    expect(start.body.url).toContain("https://facebook.example.test/dialog/oauth?state=");
  });

  it("stores the pages Facebook returns and sends the browser back to settings", async () => {
    const { app, auth, store, meta } = await setup();
    const { back, pages } = await connect(app, auth);

    expect(back.headers.location).toBe("https://app.example.test/settings?meta=connected&pages=1");
    expect(meta!.calls).toEqual(["code:good-code", "long:short-token", "pages:long-lived-token"]);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ pageName: "Cafe Luna", igUsername: "cafeluna", businessId: null });

    // The page token is encrypted at rest, not stored as-is.
    const stored = (await store.listMetaConnections((await store.findUserByEmail("a@x.com"))!.id))[0]!;
    expect(stored.sealedToken).not.toContain("page-token-secret");
    expect(stored.pageId).toBe("page-1");
  });

  it("refuses a callback whose state was tampered with", async () => {
    const { app, auth, store } = await setup();
    const start = await request(app).get("/integrations/meta/start").set(auth);
    const state = new URL(start.body.url).searchParams.get("state")!;
    const forged = `${state.split(".")[0]}.${"A".repeat(43)}`;

    const back = await request(app).get(`/integrations/meta/callback?code=good-code&state=${encodeURIComponent(forged)}`);
    expect(back.headers.location).toBe("https://app.example.test/settings?meta=failed&pages=0");
    expect(await store.listMetaConnections((await store.findUserByEmail("a@x.com"))!.id)).toEqual([]);
  });

  it("sends the browser back with a reason when the approval is refused", async () => {
    const { app } = await setup();
    const back = await request(app).get("/integrations/meta/callback?error=access_denied&error_description=User+denied");
    expect(back.headers.location).toBe("https://app.example.test/settings?meta=denied&pages=0");
  });

  it("says clearly when the app has no Meta credentials", async () => {
    const { app, auth } = await setup({ meta: null });
    const start = await request(app).get("/integrations/meta/start").set(auth);
    expect(start.status).toBe(503);
    expect(start.body).toEqual({ error: "meta_not_configured" });
  });

  it("links a page to a business, shows it there, and unlinks it", async () => {
    const { app, auth, biz } = await setup();
    const { pages } = await connect(app, auth);
    const connectionId = pages[0]!.connectionId;

    expect((await request(app).get(`/businesses/${biz.id}/integrations`).set(auth)).body).toEqual({ facebook: null, instagram: null });
    expect((await request(app).post("/integrations/meta/connections").set(auth).send({ businessId: biz.id, connectionId })).status).toBe(201);

    const linked = await request(app).get(`/businesses/${biz.id}/integrations`).set(auth);
    expect(linked.body.facebook).toMatchObject({ pageName: "Cafe Luna" });
    expect(linked.body.instagram).toMatchObject({ igUsername: "cafeluna" });

    expect((await request(app).delete(`/integrations/meta/connections/${connectionId}`).set(auth)).body).toEqual({ detached: true });
    expect((await request(app).get(`/businesses/${biz.id}/integrations`).set(auth)).body).toEqual({ facebook: null, instagram: null });
  });

  it("keeps another account out of the pages and businesses", async () => {
    const { app, auth, biz } = await setup();
    const { pages } = await connect(app, auth);
    const other = (await request(app).post("/auth/register").send({ email: "b@x.com", password: "password123", name: "B" })).body.token as string;
    const asOther = { authorization: `Bearer ${other}` };

    expect((await request(app).get("/integrations/meta/pages").set(asOther)).body).toEqual([]);
    expect((await request(app).post("/integrations/meta/connections").set(asOther).send({ businessId: biz.id, connectionId: pages[0]!.connectionId })).status).toBe(404);
    expect((await request(app).get(`/businesses/${biz.id}/integrations`).set(asOther)).status).toBe(404);
    expect((await request(app).delete(`/integrations/meta/connections/${pages[0]!.connectionId}`).set(asOther)).status).toBe(404);
  });

  it("publishes through the connected page's own token", async () => {
    const { app, auth, biz, store } = await setup();
    const { pages } = await connect(app, auth);
    await request(app).post("/integrations/meta/connections").set(auth).send({ businessId: biz.id, connectionId: pages[0]!.connectionId });

    const seen: string[] = [];
    vi.stubGlobal("fetch", (async (url: string | URL | Request) => {
      seen.push(String(url));
      return new Response(JSON.stringify({ id: "page-1_42" }), { status: 200 });
    }) as typeof fetch);

    await store.saveStrategy(biz.id, { positioning: "p", pillars: [{ name: "Tips", description: "d" }], channels: ["facebook"], postsPerWeek: 1, kpis: ["reach"] }, "approved");
    const post = await store.createPost(biz.id, "announce the menu", "facebook");
    await store.updatePost(post.id, { status: "draft_ready", content: { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup" } });
    await request(app).post(`/posts/${post.id}/approve`).set(auth);

    const published = await request(app).post(`/posts/${post.id}/publish`).set(auth);
    expect(published.status).toBe(200);
    expect(published.body.externalUrl).toBe("https://www.facebook.com/page-1_42");
    expect(seen[0]).toContain("/page-1/feed");
    expect(seen[0]).toContain("access_token=page-token-secret");
  });
});
