import { describe, expect, it } from "vitest";
import { MetaPublisher } from "../../src/providers/publishers.js";

const content = { headline: "Hello", body: "Body", hashtags: ["#a"], imagePrompt: "a cup" };
const image = { id: "img-1", data: Buffer.from([1]), mime: "image/jpeg" };
const publicUrl = (id: string) => `https://api.example.test/public/images/${id}?sig=signed`;

interface Call { url: string; body: string }

/** Answers the three Graph calls of the Instagram container flow. */
function graph(permalink = "https://www.instagram.com/p/xyz/") {
  const calls: Call[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    calls.push({ url: target, body: typeof init?.body === "string" ? init.body : "" });
    if (target.includes("/media_publish")) return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
    if (target.includes("fields=permalink")) return new Response(JSON.stringify({ permalink }), { status: 200 });
    return new Response(JSON.stringify({ id: "c1" }), { status: 200 });
  }) as typeof fetch;
  return { calls, fetchFn };
}

describe("MetaPublisher, instagram container flow", () => {
  it("creates a container from the public image url, publishes it, and returns the permalink", async () => {
    const { calls, fetchFn } = graph();
    const p = new MetaPublisher("instagram", { accessToken: "tok", igUserId: "ig1", imageUrl: publicUrl }, fetchFn);
    const result = await p.publish({ content, channel: "instagram", images: [image] });

    expect(result.externalUrl).toBe("https://www.instagram.com/p/xyz/");
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v21.0/ig1/media?access_token=tok");
    expect(JSON.parse(calls[0]!.body)).toMatchObject({ image_url: publicUrl("img-1") });
    expect(JSON.parse(calls[0]!.body).caption).toContain("Hello");
    expect(calls[1]!.url).toContain("/ig1/media_publish");
    expect(JSON.parse(calls[1]!.body)).toEqual({ creation_id: "c1" });
    expect(calls[2]!.url).toContain("fields=permalink");
  });

  it("keeps the post published when only the permalink read fails", async () => {
    const p = new MetaPublisher("instagram", { accessToken: "tok", igUserId: "ig1", imageUrl: publicUrl },
      (async (url: string | URL | Request) => {
        const target = String(url);
        if (target.includes("fields=permalink")) return new Response("{}", { status: 500 });
        return new Response(JSON.stringify({ id: target.includes("media_publish") ? "m1" : "c1" }), { status: 200 });
      }) as typeof fetch);
    expect((await p.publish({ content, channel: "instagram", images: [image] })).externalUrl).toBeNull();
  });

  it("surfaces a meta error from the container step", async () => {
    const p = new MetaPublisher("instagram", { accessToken: "tok", igUserId: "ig1", imageUrl: publicUrl },
      (async () => new Response(JSON.stringify({ error: { message: "image_url is not reachable" } }), { status: 400 })) as typeof fetch);
    await expect(p.publish({ content, channel: "instagram", images: [image] })).rejects.toThrow("image_url is not reachable");
  });

  it("refuses to publish without a public image url builder", async () => {
    const p = new MetaPublisher("instagram", { accessToken: "tok", igUserId: "ig1" }, (async () => new Response("{}")) as typeof fetch);
    await expect(p.publish({ content, channel: "instagram", images: [image] })).rejects.toThrow("PUBLIC_MEDIA_BASE_URL not set");
  });
});
