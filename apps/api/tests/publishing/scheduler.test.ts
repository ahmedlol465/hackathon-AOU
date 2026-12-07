import { describe, expect, it, vi } from "vitest";
import type { Post } from "@aou/shared";
import { MemoryStore } from "../../src/storage/index.js";
import { DbBlobs } from "../../src/providers/blobs.js";
import type { Publisher } from "../../src/providers/publishers.js";
import { createPublishingRepository } from "../../src/modules/publishing/publishing.repository.js";
import { createPublishingService } from "../../src/modules/publishing/publishing.service.js";
import { MAX_PUBLISH_ATTEMPTS, PUBLISH_CLAIM_TTL_MS, publishDuePosts } from "../../src/jobs/publish-scheduler.js";

const content = { headline: "Warm winter", body: "Come in.", hashtags: ["#cozy"], imagePrompt: "a latte" };
const businessId = "biz-1";

/** A store with one post the sweep can act on. */
async function setup(options: { status?: Post["status"]; publishAt?: string; channel?: string; publishers?: Map<string, Publisher> } = {}) {
  const store = new MemoryStore();
  const post = await store.createPost(businessId, "announce winter menu", options.channel ?? "instagram", options.publishAt ?? "2026-12-07T09:00:00.000Z");
  await store.updatePost(post.id, { status: options.status ?? "approved", content });
  const service = createPublishingService(createPublishingRepository(store), new DbBlobs(), options.publishers ?? new Map());
  return { store, service, postId: post.id };
}

const at = (iso: string) => new Date(iso);

describe("scheduled publishing", () => {
  it("publishes an approved post when its time arrives, once", async () => {
    const { store, service, postId } = await setup();
    const before = await publishDuePosts({ store, publishing: service }, at("2026-12-07T08:59:00.000Z"));
    expect(before.published).toEqual([]);

    const result = await publishDuePosts({ store, publishing: service }, at("2026-12-07T09:00:30.000Z"));
    expect(result.published).toEqual([postId]);
    expect(result.failed).toEqual([]);

    const post = (await store.getPost(postId))!;
    expect(post.status).toBe("published");
    expect(post.publishedAt).not.toBeNull();
    expect(post.externalUrl).toBeNull(); // no platform connected: recorded as a manual publish

    const again = await publishDuePosts({ store, publishing: service }, at("2026-12-07T09:05:00.000Z"));
    expect(again.published).toEqual([]);
  });

  it("waits for the post to be approved and never publishes a draft", async () => {
    const { store, service } = await setup({ status: "draft_ready" });
    const result = await publishDuePosts({ store, publishing: service }, at("2026-12-08T00:00:00.000Z"));
    expect(result.published).toEqual([]);
    expect((await store.listPosts(businessId))[0]!.status).toBe("draft_ready");
  });

  it("keeps a future post waiting until its time", async () => {
    const { store, service, postId } = await setup({ publishAt: "2027-01-01T10:00:00.000Z" });
    expect((await publishDuePosts({ store, publishing: service }, at("2026-12-31T23:00:00.000Z"))).published).toEqual([]);
    expect((await publishDuePosts({ store, publishing: service }, at("2027-01-01T10:00:01.000Z"))).published).toEqual([postId]);
  });

  it("uses the channel adapter when one is configured", async () => {
    const publish = vi.fn(async () => ({ externalUrl: "https://facebook.com/1" }));
    const publishers = new Map<string, Publisher>([["instagram", { channel: "instagram", publish }]]);
    const { store, service, postId } = await setup({ publishers });
    await publishDuePosts({ store, publishing: service }, at("2026-12-07T09:00:30.000Z"));
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ channel: "instagram" }));
    expect((await store.getPost(postId))!.externalUrl).toBe("https://facebook.com/1");
  });

  it("retries a failed delivery, then gives up after three attempts", async () => {
    const publish = vi.fn(async () => { throw new Error("meta 500: page unavailable"); });
    const publishers = new Map<string, Publisher>([["instagram", { channel: "instagram", publish }]]);
    const { store, service, postId } = await setup({ publishers });
    const now = at("2026-12-07T09:00:30.000Z");

    const first = await publishDuePosts({ store, publishing: service }, now);
    expect(first.failed).toEqual([{ postId, attempts: 1, error: "meta 500: page unavailable", gaveUp: false }]);
    expect((await store.getPost(postId))!.status).toBe("approved");
    expect((await store.getPost(postId))!.error).toBe("meta 500: page unavailable");

    await publishDuePosts({ store, publishing: service }, now);
    const third = await publishDuePosts({ store, publishing: service }, now);
    expect(third.failed[0]).toMatchObject({ attempts: MAX_PUBLISH_ATTEMPTS, gaveUp: true });
    expect((await store.getPost(postId))!.error).toContain("Scheduled publishing gave up after 3 attempts");

    await publishDuePosts({ store, publishing: service }, now);
    expect(publish).toHaveBeenCalledTimes(MAX_PUBLISH_ATTEMPTS);
    expect((await store.getPost(postId))!.status).toBe("approved");
  });

  it("publishes once when two API processes sweep at the same moment", async () => {
    const publish = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5)); // a real delivery takes time
      return { externalUrl: null };
    });
    const publishers = new Map<string, Publisher>([["instagram", { channel: "instagram", publish }]]);
    const { store, service, postId } = await setup({ publishers });
    const now = at("2026-12-07T09:00:30.000Z");

    const [first, second] = await Promise.all([
      publishDuePosts({ store, publishing: service }, now),
      publishDuePosts({ store, publishing: service }, now),
    ]);

    expect([...first.published, ...second.published]).toEqual([postId]);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("picks up a post whose claiming process died before publishing it", async () => {
    const { store, service, postId } = await setup();
    const now = at("2026-12-07T09:00:30.000Z");
    // A claim with no delivery behind it, as a crashed process leaves it.
    await store.claimDuePosts({ claimId: "dead-process", now: now.toISOString() });

    expect((await publishDuePosts({ store, publishing: service }, now)).published).toEqual([]);
    const later = new Date(now.getTime() + PUBLISH_CLAIM_TTL_MS + 1_000);
    expect((await publishDuePosts({ store, publishing: service }, later)).published).toEqual([postId]);
  });

  it("does not touch a post that was published by hand before its time", async () => {
    const { store, service, postId } = await setup();
    await store.updatePost(postId, { status: "published", publishedAt: "2026-12-07T08:00:00.000Z" });
    expect((await publishDuePosts({ store, publishing: service }, at("2026-12-07T09:30:00.000Z"))).published).toEqual([]);
  });
});
