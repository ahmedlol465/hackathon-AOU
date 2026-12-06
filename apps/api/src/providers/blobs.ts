import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** Where generated image bytes live. The post_images row always keeps metadata; bytes are the swappable part. */
export interface ImageBlobs {
  /** When true, callers also write the bytes into the DB row (this backend stores nothing). */
  readonly keepDbCopy: boolean;
  /** Persist bytes for an image id. ext includes the dot (".png"). */
  put(id: string, data: Buffer, ext: string): Promise<void>;
  /** Bytes for an image id, or null when this backend does not have them (caller falls back to the DB copy). */
  get(id: string): Promise<Buffer | null>;
}

/** Default: bytes stay in the DB row (data_base64) as before. put() is a no-op and get() always misses. */
export class DbBlobs implements ImageBlobs {
  readonly keepDbCopy = true;
  async put(): Promise<void> {}
  async get(): Promise<Buffer | null> { return null; }
}

/**
 * File-backed: bytes go to <dir>/<id>.<ext> and the DB row stores only metadata (empty data_base64).
 * Trade-off vs DbBlobs: no DB bloat and cheap streaming, but the directory needs its own backup -
 * a deleted file means the image is gone. Enabled via IMAGE_STORAGE_DIR.
 */
export class FsBlobs implements ImageBlobs {
  readonly keepDbCopy = false;
  private constructor(private dir: string) {}
  static async open(dir: string): Promise<FsBlobs> {
    await mkdir(dir, { recursive: true });
    return new FsBlobs(dir);
  }
  async put(id: string, data: Buffer, ext: string): Promise<void> {
    await writeFile(path.join(this.dir, `${id}${ext}`), data, { mode: 0o600 });
  }
  async get(id: string): Promise<Buffer | null> {
    const hit = (await readdir(this.dir)).find((f) => f.startsWith(`${id}.`));
    return hit ? readFile(path.join(this.dir, hit)) : null;
  }
}

export function extForMime(mime: string): string {
  const ext = mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return ext ? `.${ext}` : ".bin";
}
