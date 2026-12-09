import { describe, expect, it } from "vitest";
import { CloudflareImageProvider, cloudflareConfigFromEnv, FLUX2_KLEIN_4B, FLUX_MODEL } from "../../src/providers/cloudflare-images.js";

const cfg = { accountId: "acc123", apiToken: "tok", model: FLUX_MODEL, steps: 4 };
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 1)]);
const reply = (obj: unknown, status = 200) => (async () => new Response(JSON.stringify(obj), { status })) as unknown as typeof fetch;

describe("CloudflareImageProvider", () => {
  it("calls the Workers AI run endpoint and decodes the image", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ success: true, result: { image: jpeg.toString("base64") } }));
    }) as unknown as typeof fetch;
    const img = await new CloudflareImageProvider(cfg, f).generate("a latte");
    expect(seen?.url).toBe("https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/black-forest-labs/flux-1-schnell");
    expect((seen?.init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(JSON.parse(String(seen?.init.body))).toEqual({ prompt: "a latte", steps: 4 });
    expect(img.mime).toBe("image/jpeg");
    expect(img.data.equals(jpeg)).toBe(true);
  });

  it("rejects HTTP errors, empty and non-image results without leaking the token", async () => {
    await expect(new CloudflareImageProvider(cfg, reply({}, 429)).generate("x")).rejects.toThrow("429");
    await expect(new CloudflareImageProvider(cfg, reply({ success: false, result: {} })).generate("x")).rejects.toThrow("no image");
    await expect(new CloudflareImageProvider(cfg, reply({ success: true, result: { image: Buffer.alloc(300, 7).toString("base64") } })).generate("x")).rejects.toThrow("unknown image format");
    await expect(new CloudflareImageProvider(cfg, reply({ success: true, result: { image: "AAAA" } })).generate("x")).rejects.toThrow("invalid image");
    await new CloudflareImageProvider(cfg, reply({}, 500)).generate("x").catch((e: Error) => expect(e.message).not.toContain("tok"));
  });

  it("names the cause so the screen can explain it instead of saying try again", async () => {
    await expect(new CloudflareImageProvider(cfg, reply({}, 401)).generate("x")).rejects.toMatchObject({ code: "auth" });
    await expect(new CloudflareImageProvider(cfg, reply({}, 403)).generate("x")).rejects.toMatchObject({ code: "auth" });
    await expect(new CloudflareImageProvider(cfg, reply({}, 429)).generate("x")).rejects.toMatchObject({ code: "quota" });
    await expect(new CloudflareImageProvider(cfg, reply({}, 404)).generate("x")).rejects.toMatchObject({ code: "model" });
    await expect(new CloudflareImageProvider(cfg, reply({}, 500)).generate("x")).rejects.toMatchObject({ code: "provider" });
    const offline = (async () => { throw new Error("fetch failed: ETIMEDOUT"); }) as unknown as typeof fetch;
    await expect(new CloudflareImageProvider(cfg, offline).generate("x")).rejects.toMatchObject({ code: "timeout" });
  });

  it("config from env: needs both values, clamps steps", () => {
    expect(cloudflareConfigFromEnv({})).toBeNull();
    expect(cloudflareConfigFromEnv({ CLOUDFLARE_ACCOUNT_ID: "a" })).toBeNull();
    expect(cloudflareConfigFromEnv({ CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_IMAGE_STEPS: "99" })?.steps).toBe(8);
    expect(cloudflareConfigFromEnv({ CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t" })?.steps).toBe(4);
  });

  it("FLUX.2 klein 4B sends multipart prompt/width/height", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ success: true, result: { image: jpeg.toString("base64") } }));
    }) as unknown as typeof fetch;
    await new CloudflareImageProvider({ ...cfg, model: FLUX2_KLEIN_4B, size: 768 }, f).generate("a latte");
    expect(seen?.url).toContain("/ai/run/@cf/black-forest-labs/flux-2-klein-4b");
    const form = seen?.init.body as FormData;
    expect(form.get("prompt")).toBe("a latte");
    expect(form.get("width")).toBe("768");
    expect(form.get("height")).toBe("768");
    expect((seen?.init.headers as Record<string, string>)["content-type"]).toBeUndefined();
  });

  it("refuses non-commercial models and bad sizes", () => {
    const base = { CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t" };
    expect(() => cloudflareConfigFromEnv({ ...base, CLOUDFLARE_IMAGE_MODEL: "@cf/black-forest-labs/flux-2-dev" })).toThrow("commercial");
    expect(() => cloudflareConfigFromEnv({ ...base, CLOUDFLARE_IMAGE_MODEL: "@cf/black-forest-labs/flux-2-klein-9b" })).toThrow("commercial");
    expect(cloudflareConfigFromEnv({ ...base, CLOUDFLARE_IMAGE_MODEL: FLUX2_KLEIN_4B })?.model).toBe(FLUX2_KLEIN_4B);
    expect(cloudflareConfigFromEnv({ ...base, CLOUDFLARE_IMAGE_SIZE: "5000" })?.size).toBe(1024);
    expect(cloudflareConfigFromEnv({ ...base, CLOUDFLARE_IMAGE_SIZE: "512" })?.size).toBe(512);
  });
});
