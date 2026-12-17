import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { audienceEvidence, type AudienceEvidence } from "@aou/shared";
import { z } from "zod";

export interface EvidenceCollector {
  /** Domains are chosen per business: the deployment's trusted floor plus what this market needs. */
  collect(query: string, existing: AudienceEvidence[], domains?: string[]): Promise<AudienceEvidence[]>;
  /** The domains this deployment always allows, whatever the market. */
  readonly floor?: string[];
}

/** A public DNS name, and nothing else: no scheme, no path, no port, no IP, no local name. */
export function validDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase();
  return !!d && d.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(d) && !isIP(d) && !/(^|\.)(localhost|local|internal|test|invalid)$/.test(d);
}

/** The trusted floor plus this market's domains, deduplicated, capped at five, invalid ones dropped. */
export function mergeDomains(floor: string[], extra: string[] = []): string[] {
  return [...new Set([...floor, ...extra].map((d) => d.trim().toLowerCase()).filter(validDomain))].slice(0, 5);
}
const results = z.object({ results: z.array(z.object({ url: z.string(), content: z.string(), published_date: z.string().nullish() })).max(100) });
export function evidenceCollectorFromEnv(env: NodeJS.ProcessEnv = process.env): EvidenceCollector | undefined {
  if (!env.TAVILY_API_KEY) return undefined;
  const domains = (env.EVIDENCE_ALLOWED_DOMAINS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!domains.length || domains.length > 5 || domains.some((d) => !validDomain(d))) {
    throw new Error("Set EVIDENCE_ALLOWED_DOMAINS to 1-5 public DNS domains before enabling evidence search");
  }
  return new TavilyEvidenceCollector(env.TAVILY_API_KEY, domains);
}

/** Fetches only the search provider. Never follows or downloads returned URLs.
 * Search excerpts are source observations, not validated audience research. */
export class TavilyEvidenceCollector implements EvidenceCollector {
  constructor(private apiKey: string, private domains: string[], private fetchFn: typeof fetch = fetch) {}
  get floor() { return [...this.domains]; }
  async collect(query: string, existing: AudienceEvidence[], extra: string[] = []): Promise<AudienceEvidence[]> {
    const available = Math.min(5, 20 - existing.length);
    if (available <= 0) return [];
    const domains = mergeDomains(this.domains, extra);
    const response = await this.fetchFn("https://api.tavily.com/search", {
      method: "POST", headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ query: query.slice(0, 400), search_depth: "basic", max_results: available, include_domains: domains, include_answer: false, include_raw_content: false, include_images: false }),
      signal: AbortSignal.timeout(12_000), redirect: "error",
    });
    if (!response.ok) throw new Error(`Evidence search unavailable (${response.status})`);
    const payload = results.parse(await response.json());
    const seen = new Set(existing.map((e) => e.url));
    const ids = new Set(existing.map((e) => e.id));
    const evidence: AudienceEvidence[] = [];
    for (const item of payload.results) {
      let url: URL;
      try { url = new URL(item.url); } catch { continue; }
      if (url.protocol !== "https:" || url.username || url.password || url.port || !domains.some((d) => url.hostname === d || url.hostname === `www.${d}`)) continue;
      url.hash = "";
      if (seen.has(url.href)) continue;
      const retrievedAt = new Date().toISOString();
      const date = item.published_date ? new Date(item.published_date) : null;
      const id = `search-${createHash("sha256").update(url.href).digest("hex").slice(0, 20)}`;
      if (ids.has(id)) continue;
      const parsed = audienceEvidence.safeParse({ id, url: url.href, observedAt: retrievedAt, retrievedAt, origin: "search_excerpt", observation: item.content.slice(0, 2000), ...(date && !Number.isNaN(date.getTime()) ? { publishedAt: date.toISOString() } : {}) });
      if (!parsed.success) continue;
      seen.add(url.href); ids.add(id); evidence.push(parsed.data);
      if (evidence.length >= available) break;
    }
    return evidence;
  }
}
