import { ImageProviderError, type GeneratedImage, type ImageProvider } from "./images.js";

export const FLUX_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const FLUX2_KLEIN_4B = "@cf/black-forest-labs/flux-2-klein-4b";

/** Only models with a commercial-use licence (Apache-2.0). flux-2-dev and flux-2-klein-9b are non-commercial and are refused. */
export const ALLOWED_MODELS = [FLUX_MODEL, FLUX2_KLEIN_4B];
const isFlux2 = (m: string) => m.includes("/flux-2-");

export interface CloudflareConfig { accountId: string; apiToken: string; model: string; steps: number; size?: number }

export function cloudflareConfigFromEnv(env: NodeJS.ProcessEnv = process.env): CloudflareConfig | null {
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_API_TOKEN) return null;
  const steps = Number(env.CLOUDFLARE_IMAGE_STEPS ?? 4);
  const model = env.CLOUDFLARE_IMAGE_MODEL ?? FLUX_MODEL;
  if (!ALLOWED_MODELS.includes(model)) throw new Error(`CLOUDFLARE_IMAGE_MODEL must be one of: ${ALLOWED_MODELS.join(", ")} (others lack a commercial licence)`);
  const size = Number(env.CLOUDFLARE_IMAGE_SIZE ?? 1024);
  return {
    size: Number.isInteger(size) && size >= 256 && size <= 1024 && size % 16 === 0 ? size : 1024,
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_API_TOKEN,
    model,
    steps: Number.isInteger(steps) ? Math.min(8, Math.max(1, steps)) : 4,
  };
}

/** Cloudflare answers with a status that says what went wrong; the message is what tells the user. */
function codeForStatus(status: number): "auth" | "quota" | "model" | "provider" {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "quota";
  if (status === 404) return "model";
  return "provider";
}

/** Cloudflare Workers AI text-to-image (FLUX.1 schnell). Returns JPEG bytes. */
export class CloudflareImageProvider implements ImageProvider {
  constructor(private cfg: CloudflareConfig, private fetchFn: typeof fetch = fetch) {}
  async generate(prompt: string): Promise<GeneratedImage> {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.cfg.accountId)}/ai/run/${this.cfg.model}`;
    const p = prompt.slice(0, 2048);
    let init: RequestInit;
    if (isFlux2(this.cfg.model)) {
      // FLUX.2 models take multipart form data even for a plain prompt. Klein always runs 4 steps.
      const form = new FormData();
      form.append("prompt", p);
      form.append("width", String(this.cfg.size ?? 1024));
      form.append("height", String(this.cfg.size ?? 1024));
      init = { method: "POST", headers: { authorization: `Bearer ${this.cfg.apiToken}` }, body: form };
    } else {
      init = {
        method: "POST",
        headers: { authorization: `Bearer ${this.cfg.apiToken}`, "content-type": "application/json" },
        body: JSON.stringify({ prompt: p, steps: this.cfg.steps }),
      };
    }
    let res: Response;
    try {
      res = await this.fetchFn(url, init);
    } catch (e) {
      const message = (e as Error).message;
      const code = /timeout|timed out|aborted|ETIMEDOUT|ECONNRESET/i.test(message) ? "timeout" : "provider";
      throw new ImageProviderError(code, `Cloudflare image request failed: ${message}`);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new ImageProviderError(codeForStatus(res.status), `Cloudflare image request failed: ${res.status}${detail ? ` ${detail.slice(0, 300)}` : ""}`);
    }
    const body = (await res.json()) as { success?: boolean; result?: { image?: string } };
    const b64 = body.result?.image;
    if (!body.success || !b64) throw new ImageProviderError("provider", "Cloudflare returned no image");
    const data = Buffer.from(b64, "base64");
    if (data.length < 100) throw new ImageProviderError("provider", "Cloudflare returned an invalid image");
    // Magic bytes: JPEG or PNG. Anything else is rejected rather than stored.
    const mime = data[0] === 0xff && data[1] === 0xd8 ? "image/jpeg" : data.subarray(1, 4).toString() === "PNG" ? "image/png" : null;
    if (!mime) throw new ImageProviderError("provider", "Cloudflare returned an unknown image format");
    return { data, mime };
  }
}
