import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { JPEG_QUALITY, MAX_IMAGE_WIDTH, compressImage } from "../../src/lib/image-compress.js";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#3366cc" } }).png().toBuffer();

describe("compressImage", () => {
  it("shrinks a large picture to a sized JPEG", async () => {
    const original = await solid(2000, 1500);
    const out = await compressImage(original, "image/png");
    expect(out.mime).toBe("image/jpeg");
    expect(JPEG_QUALITY).toBeGreaterThan(60);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(MAX_IMAGE_WIDTH);
    expect(meta.height).toBe(Math.round((1500 * MAX_IMAGE_WIDTH) / 2000));
    expect(out.data.length).toBeLessThan(original.length);
  });

  it("never upscales a small picture", async () => {
    const out = await compressImage(await solid(400, 300), "image/png");
    expect((await sharp(out.data).metadata()).width).toBe(400);
  });

  it("refuses bytes that are not an image", async () => {
    await expect(compressImage(Buffer.from("not an image"), "image/png")).rejects.toThrow();
  });
});
