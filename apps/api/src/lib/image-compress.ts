import sharp from "sharp";

/** Marketing images never need to be wider than this; Meta and the web UI both stay sharp at 1080. */
export const MAX_IMAGE_WIDTH = 1080;
export const JPEG_QUALITY = 82;

export interface CompressedImage { data: Buffer; mime: string }

/**
 * Re-encodes an image to a sized JPEG before it is stored.
 *
 * Why: provider output arrives at 1024px+ PNG or full-quality JPEG, which is several times
 * larger than needed. Compressing at write time keeps the database (or the image directory)
 * small, makes the export zip smaller, and gives Meta a file it fetches quickly. EXIF
 * orientation is applied and the metadata is dropped, so no camera/location data is kept.
 * Everything becomes JPEG: these are photos for social posts, not transparent graphics.
 */
export async function compressImage(data: Buffer, mime: string): Promise<CompressedImage> {
  const pipeline = sharp(data, { failOn: "error" }).rotate();
  const { width } = await pipeline.metadata();
  const sized = width && width > MAX_IMAGE_WIDTH ? pipeline.resize({ width: MAX_IMAGE_WIDTH }) : pipeline;
  const out = await sized.jpeg({ quality: JPEG_QUALITY, mozjpeg: true }).toBuffer();
  if (!out.length) throw new Error(`empty image after compressing ${mime}`);
  return { data: out, mime: "image/jpeg" };
}
