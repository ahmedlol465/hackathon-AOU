import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { validateRuntimeRole } from "../../src/bootstrap/runtime.js";
import { MemoryStore } from "../../src/storage/index.js";
import { createPostsRepository } from "../../src/modules/posts/posts.repository.js";
import { createPostsService } from "../../src/modules/posts/posts.service.js";
import { MockProvider } from "../../src/providers/llm.js";
import { MockImageProvider } from "../../src/providers/images.js";
import { InlineQueue } from "../../src/jobs/post-queue.js";

describe("module/runtime boundaries", () => {
  it("keeps ownership enforcement in the service even without HTTP middleware", async () => {
    const store = new MemoryStore();
    const business = await store.createBusiness("owner-a", { name: "Shop", industry: "retail" });
    const service = createPostsService(createPostsRepository(store), new InlineQueue());
    await expect(service.list("owner-b", business.id)).rejects.toMatchObject({ status: 404, code: "not_found" });
    expect(await service.list("owner-a", business.id)).toEqual([]);
  });

  it("converts unexpected async storage errors into a generic HTTP failure", async () => {
    const store = new MemoryStore();
    const fail = vi.spyOn(store, "listBusinesses").mockRejectedValue(new Error("private-database-detail"));
    const app = createApp({ store, config: { port: 0, jwtSecret: "test-secret-test-secret" }, llm: new MockProvider([]), queue: new InlineQueue(), images: new MockImageProvider() });
    const token = (await request(app).post("/auth/register").send({ name: "A", email: "owner@example.com", password: "password123" })).body.token;
    const response = await request(app).get("/businesses").set("authorization", `Bearer ${token}`);
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "internal_error" });
    expect(response.text).not.toContain("private-database-detail");
    fail.mockRestore();
  });

  it("requires shared durable state for separate API and AI worker processes", () => {
    expect(() => validateRuntimeRole("embedded", {})).not.toThrow();
    expect(() => validateRuntimeRole("api", {})).toThrow("DATABASE_URL and REDIS_URL");
    expect(() => validateRuntimeRole("worker", { REDIS_URL: "redis://localhost" })).toThrow("DATABASE_URL and REDIS_URL");
    expect(() => validateRuntimeRole("worker", { DATABASE_URL: "postgres://localhost/db", REDIS_URL: "redis://localhost" })).not.toThrow();
  });
});
