import type { BrandProfile } from "@aou/shared";

export interface GeneratedImage { data: Buffer; mime: string }

/** Provider-agnostic. A Cloudflare / Hugging Face / other adapter implements this later. */
export interface ImageProvider { generate(prompt: string): Promise<GeneratedImage> }

/** Adds brand colours and tone to the writer's image prompt. No text in the image. */
export function brandImagePrompt(imagePrompt: string, profile: BrandProfile): string {
  const colors = profile.colors.length ? ` Colour palette: ${profile.colors.join(", ")}.` : "";
  return `${imagePrompt}.${colors} Mood: ${profile.tone.join(", ")}. Clean marketing photo style, no text or logos in the image.`.slice(0, 1000);
}

const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
/** Test double: returns a 1x1 PNG and records prompts. */
export class MockImageProvider implements ImageProvider {
  prompts: string[] = [];
  constructor(private fail = false) {}
  async generate(prompt: string) {
    this.prompts.push(prompt);
    if (this.fail) throw new Error("image provider down");
    return { data: PNG_1PX, mime: "image/png" };
  }
}
