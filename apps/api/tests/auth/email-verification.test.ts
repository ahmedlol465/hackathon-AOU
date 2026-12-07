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
  const tokenFrom = (mail: Mail | undefined) => mail!.text.match(/token=([A-Za-z0-9_-]+)/)![1]!;
  return { app, mailer, register, tokenFrom };
}

describe("email verification", () => {
  it("mails a link on registration and marks the address verified once", async () => {
    const s = setup();
    const registered = await s.register();
    expect(registered.status).toBe(201);
    const auth = { authorization: `Bearer ${registered.body.token}` };

    const mail = s.mailer.sent.at(-1);
    expect(mail?.subject).toContain("Confirm your email");
    expect(mail?.text).toContain("https://app.example.test/verify-email?token=");
    expect((await request(s.app).get("/auth/me").set(auth)).body).toMatchObject({ email: "a@x.com", emailVerifiedAt: null });

    const token = s.tokenFrom(mail);
    const verified = await request(s.app).post("/auth/verify-email").send({ token });
    expect(verified.status).toBe(200);
    expect(verified.body.verified).toBe(true);
    expect((await request(s.app).get("/auth/me").set(auth)).body.emailVerifiedAt).toBeTruthy();

    expect((await request(s.app).post("/auth/verify-email").send({ token })).status).toBe(400);
  });

  it("resends only while the address is unverified", async () => {
    const s = setup();
    const registered = await s.register();
    const auth = { authorization: `Bearer ${registered.body.token}` };

    const resent = await request(s.app).post("/auth/verify-email/resend").set(auth);
    expect(resent.status).toBe(200);
    const token = s.tokenFrom(s.mailer.sent.at(-1));
    await request(s.app).post("/auth/verify-email").send({ token });

    const after = await request(s.app).post("/auth/verify-email/resend").set(auth);
    expect(after.status).toBe(409);
    expect(after.body).toEqual({ error: "already_verified" });
  });

  it("needs a token for the account routes", async () => {
    const s = setup();
    expect((await request(s.app).get("/auth/me")).status).toBe(401);
    expect((await request(s.app).post("/auth/verify-email/resend")).status).toBe(401);
  });

  it("still registers when the mail cannot be sent", async () => {
    const store = new MemoryStore();
    const app = createApp({
      store, config: cfg, llm: new MockProvider(["x"]), queue: new InlineQueue(), images: new MockImageProvider(),
      mailer: { async send() { throw new Error("smtp down"); } },
    });
    expect((await request(app).post("/auth/register").send({ email: "b@x.com", password: "password123", name: "B" })).status).toBe(201);
  });
});
