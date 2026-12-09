import { isIP } from "node:net";
import { z } from "zod";

/** Keep stored page text useful without letting one page crowd out the rest of the evidence. */
export const SOURCE_CONTENT_LIMIT = 8_000;

export interface SourceExtractor {
  extract(url: string): Promise<string>;
}

const extracted = z.object({
  results: z.array(z.object({ url: z.string(), raw_content: z.string() })).max(20),
});

export class TavilySourceExtractor implements SourceExtractor {
  constructor(private apiKey: string, private fetchFn: typeof fetch = fetch) {}
  async extract(url: string): Promise<string> {
    const response = await this.fetchFn("https://api.tavily.com/extract", {
      method: "POST", headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ urls: [url], extract_depth: "basic", format: "markdown", include_images: false }),
      signal: AbortSignal.timeout(12_000), redirect: "error",
    });
    if (!response.ok) throw new Error(`Source extraction unavailable (${response.status})`);
    const payload = extracted.parse(await response.json());
    const content = payload.results[0]?.raw_content.trim();
    if (!content) throw new Error("Source extraction returned no content");
    return content.slice(0, SOURCE_CONTENT_LIMIT);
  }
}

export function sourceExtractorFromEnv(env: NodeJS.ProcessEnv = process.env): SourceExtractor | undefined {
  return env.TAVILY_API_KEY ? new TavilySourceExtractor(env.TAVILY_API_KEY) : undefined;
}

/** A public HTTPS page URL, or null when it could reach the local machine or a private network. */
export function publicSourceUrl(value: string): URL | null {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const raw = value.trim(), authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(raw)?.[1] ?? "";
  const hostPort = authority.slice(authority.lastIndexOf("@") + 1);
  if (hostPort.startsWith("[") ? /^\[[^\]]+\]:\d+$/.test(hostPort) : /:\d+$/.test(hostPort)) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const address = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (!host || (!address.includes(".") && !isIP(address))) return null;
  if (/^(localhost|.*\.(localhost|local|internal|test|invalid|home\.arpa))$/.test(host)) return null;
  const version = isIP(address);
  if (version === 4 && privateIpv4(address)) return null;
  if (version === 6 && privateIpv6(address)) return null;
  return url;
}

function privateIpv4(address: string) {
  const [a = 0, b = 0, c = 0] = address.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)
    || a >= 224;
}

function privateIpv6(address: string) {
  const value = address.toLowerCase();
  return value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd")
    || /^fe[89ab]/.test(value) || value.startsWith("ff") || value.startsWith("::ffff:")
    || value.startsWith("64:ff9b:") || value.startsWith("2001:db8:");
}
