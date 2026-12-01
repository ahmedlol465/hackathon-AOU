import type { GeneratedImage, ImageProvider } from "./images.js";

export const FLUX_MODEL = "@cf/black-forest-labs/flux-1-schnell";

export interface CloudflareConfig { accountId: string; apiToken: string; model: string; steps: number }

export function cloudflareConfigFromEnv(env: NodeJS.ProcessEnv = process.env): CloudflareConfig | null {
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_API_TOKEN) return null;
  const steps = Number(env.CLOUDFLARE_IMAGE_STEPS ?? 4);
  return {
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_API_TOKEN,
    model: env.CLOUDFLARE_IMAGE_MODEL ?? FLUX_MODEL,
    steps: Number.isInteger(steps) ? Math.min(8, Math.max(1, steps)) : 4,
  };
}

/** Cloudflare Workers AI text-to-image (FLUX.1 schnell). Returns JPEG bytes. */
export class CloudflareImageProvider implements ImageProvider {
  constructor(private cfg: CloudflareConfig, private fetchFn: typeof fetch = fetch) {}
  async generate(prompt: string): Promise<GeneratedImage> {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.cfg.accountId)}/ai/run/${this.cfg.model}`;
    const res = await this.fetchFn(url, {
      method: "POST",
      headers: { authorization: `Bearer ${this.cfg.apiToken}`, "content-type": "application/json" },
      body: JSON.stringify({ prompt: prompt.slice(0, 2048), steps: this.cfg.steps }),
    });
    if (!res.ok) throw new Error(`Cloudflare image request failed: ${res.status}`);
    const body = (await res.json()) as { success?: boolean; result?: { image?: string } };
    const b64 = body.result?.image;
    if (!body.success || !b64) throw new Error("Cloudflare returned no image");
    const data = Buffer.from(b64, "base64");
    if (data.length < 100) throw new Error("Cloudflare returned an invalid image");
    // Magic bytes: JPEG or PNG. Anything else is rejected rather than stored.
    const mime = data[0] === 0xff && data[1] === 0xd8 ? "image/jpeg" : data.subarray(1, 4).toString() === "PNG" ? "image/png" : null;
    if (!mime) throw new Error("Cloudflare returned an unknown image format");
    return { data, mime };
  }
}
