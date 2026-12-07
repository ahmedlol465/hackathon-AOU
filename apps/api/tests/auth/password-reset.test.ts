import { createHash } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";
import type { Mail, Mailer } from "../../src/lib/mailer.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { MockProvider } from "../../src/providers/llm.js";
import { MemoryStore } from "../../src/storage/index.js";

const cfg = { port: 0, jwtSecret: "test-secret-test-secret", webBaseUrl: "https://app.example.test" };

class CapturingMailer implements Mailer {
  sent: Mail[] = [];
  async send(mail: Mail) { this.sent.push(mail); return "logged" as const; }
}

function setup() {
  const store = new MemoryStore();
  const mailer = new CapturingMailer();
  const app = createApp({ store, config: cfg, llm: new MockProvider(["x"]), queue: new InlineQueue(), images: new MockImageProvider(), mailer });
  const register = (email = "a@x.com") => request(app).post("/auth/register").send({ email, password: "password123", name: "Ann" });
  const login = (password: string, email = "a@x.com") => request(app).post("/auth/login").send({ email, password });
  const forgot = (email = "a@x.com") => request(app).post("/auth/forgot-password").send({ email });
  const reset = (token: string, password = "brand-new-password") => request(app).post("/auth/reset-password").send({ token, password });
  return { app, store, mailer, register, login, forgot, reset };
}

/** Pulls the one-time token out of the link in the last message. */
function tokenFrom(mail: Mail | undefined): string {
  const match = mail?.text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error(`no token in mail: ${mail?.text ?? "none"}`);
  return match[1]!;
}

describe("password reset", () => {
  it("sends a one-time link and sets the new password", async () => {
    const s = setup();
    await s.register();
    expect((await s.forgot()).status).toBe(202);

    const mail = s.mailer.sent.at(-1);
    expect(mail?.to).toBe("a@x.com");
    expect(mail?.text).toContain("https://app.example.test/reset-password?token=");
    const token = tokenFrom(mail);

    expect((await s.reset(token)).body).toEqual({ reset: true });
    expect((await s.login("brand-new-password")).status).toBe(200);
    expect((await s.login("password123")).status).toBe(401);
  });

  it("answers the same way for an address that has no account, and sends nothing", async () => {
    const s = setup();
    await s.register();
    const before = s.mailer.sent.length;
    const res = await s.forgot("nobody@x.com");
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ requested: true });
    expect(s.mailer.sent).toHaveLength(before);
  });

  it("refuses a link that was already used", async () => {
    const s = setup();
    await s.register();
    await s.forgot();
    const token = tokenFrom(s.mailer.sent.at(-1));
    expect((await s.reset(token)).status).toBe(200);
    const again = await s.reset(token, "another-password");
    expect(again.status).toBe(400);
    expect(again.body).toEqual({ error: "invalid_token" });
  });

  it("refuses an expired link", async () => {
    const s = setup();
    const user = (await s.register()).body.user as { id: string };
    const raw = "expired-token-value-1234567890";
    await s.store.createAuthToken({
      id: "11111111-1111-4111-8111-111111111111", userId: user.id, kind: "reset",
      tokenHash: createHash("sha256").update(raw).digest("hex"),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect((await s.reset(raw)).status).toBe(400);
  });

  it("refuses an unknown token and a password that is too short", async () => {
    const s = setup();
    await s.register();
    expect((await s.reset("not-a-real-token-value")).status).toBe(400);
    await s.forgot();
    const token = tokenFrom(s.mailer.sent.at(-1));
    expect((await s.reset(token, "short")).status).toBe(400);
    // The bad attempt did not burn the link.
    expect((await s.reset(token)).status).toBe(200);
  });

  it("invalidates the previous link when a new one is requested", async () => {
    const s = setup();
    await s.register();
    await s.forgot();
    const first = tokenFrom(s.mailer.sent.at(-1));
    await s.forgot();
    const second = tokenFrom(s.mailer.sent.at(-1));
    expect(first).not.toBe(second);
    expect((await s.reset(first)).status).toBe(400);
    expect((await s.reset(second)).status).toBe(200);
  });

  it("keeps working when the mailer itself fails", async () => {
    const s = setup();
    await s.register();
    const broken = createApp({
      store: s.store, config: cfg, llm: new MockProvider(["x"]), queue: new InlineQueue(), images: new MockImageProvider(),
      mailer: { async send() { throw new Error("smtp down"); } },
    });
    const res = await request(broken).post("/auth/forgot-password").send({ email: "a@x.com" });
    expect(res.status).toBe(202); // the caller still learns nothing
  });
});
