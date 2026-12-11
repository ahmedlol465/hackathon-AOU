import { researchAnalysis, researchClaim, type AudienceEvidence, type BrandProfile, type Business, type ResearchReport } from "@aou/shared";
import { z } from "zod";
import type { LLMProvider } from "../../providers/llm.js";
import { completeJson } from "../../providers/structured-output.js";
import type { EvidenceCollector } from "../posts/ai/generation/evidence.js";
import { INTELLIGENCE_POLICY, RESEARCH_ANALYST, RESEARCH_PLANNER, RESEARCH_VERIFIER } from "./prompts.js";

/** Bounded research actions, with a separate critic and immutable provenance inside the strategy JSON. */
export async function researchBrand(llm: LLMProvider, business: Business, profile: BrandProfile, collector?: EvidenceCollector): Promise<ResearchReport> {
  const actions: ResearchReport["actions"] = [];
  const act = (action: string, reason: string) => actions.push({ action, reason, at: new Date().toISOString() });
  const facts = { name: business.name, industry: business.industry, country: business.country, description: business.description?.slice(0, 500), profile };
  const sources: AudienceEvidence[] = [];
  const missing: string[] = [];
  const ask = <T extends z.ZodTypeAny>(system: string, data: unknown, schema: T) => completeJson(llm, [{ role: "system", content: system }, { role: "user", content: JSON.stringify(data) }], schema);
  if (collector) {
    try {
      const plan = await ask(RESEARCH_PLANNER, facts, z.object({ queries: z.array(z.object({ query: z.string().min(3).max(350), purpose: z.enum(["market", "competitors", "culture"]), reason: z.string().min(1).max(500) })).max(3), missing: z.array(z.string()).max(20) }));
      missing.push(...plan.missing);
      for (const item of plan.queries) {
        act(`search_${item.purpose}`, item.reason);
        const query = item.query.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "").replace(/\+?\d[\d ()-]{7,}\d/g, "").trim();
        try { if (query.length >= 3) sources.push(...await collector.collect(query, sources)); else missing.push("Search query contained insufficient non-personal context"); } catch { missing.push(`Search unavailable: ${item.purpose}`); }
      }
    } catch { missing.push("Research planning unavailable"); }
  } else { missing.push("Live search is not configured"); act("proceed_provisionally", "Use owner facts and explicitly uncertain hypotheses; live research is unavailable."); }
  const unique = [...new Map(sources.map(source => [source.url, source])).values()].slice(0, 20);
  const ids = new Set(unique.map(source => source.id));
  const grounded = (claim: z.infer<typeof researchClaim>) => {
    const sourceIds = claim.sourceIds.filter(id => ids.has(id));
    return sourceIds.length && sourceIds.length === claim.sourceIds.length ? { ...claim, sourceIds } : { ...claim, sourceIds, status: "unknown" as const, reason: "No valid supporting source was supplied." };
  };
  let analysis: z.infer<typeof researchAnalysis>;
  try {
    act("analyse", "Assess business-specific market, competitors and cultural uncertainties before strategy.");
    analysis = await ask(RESEARCH_ANALYST, { facts, sources: unique }, researchAnalysis);
    analysis.claims = [...analysis.claims, ...analysis.competitors.map(row => ({ claim: `${row.name}: ${row.findings}`, sourceIds: row.sourceIds, status: "unknown" as const, reason: "Competitor findings require source review." }))].slice(0, 20);
    analysis.claims = analysis.claims.map(grounded);
    act("verify", "Independently challenge every claim against the supplied source excerpts.");
    try {
      const checked = await ask(RESEARCH_VERIFIER, { analysis, claims: analysis.claims, sources: unique }, z.object({ claims: z.array(researchClaim).max(20), missing: z.array(z.string()).max(20) }));
      if (checked.claims.length !== analysis.claims.length || new Set(checked.claims.map(claim => claim.claim)).size !== checked.claims.length || analysis.claims.some(claim => !checked.claims.some(row => row.claim === claim.claim))) throw new Error("Critic changed claims");
      analysis.claims = checked.claims.map(grounded); missing.push(...checked.missing);
    } catch { analysis.claims = analysis.claims.map(claim => ({ ...claim, status: "unknown" })); missing.push("Independent claim review unavailable"); }
    analysis.competitors = analysis.competitors.map(row => ({ ...row, sourceIds: row.sourceIds.filter(id => ids.has(id)) }));
  } catch {
    missing.push("Analysis unavailable; owner review required");
    analysis = { market: { summary: profile.summary, opportunities: [], risks: [] }, culture: { guidance: [], risks: [] }, competitors: profile.competitors.slice(0, 10).map(name => ({ name, findings: "Owner-named alternative; not independently researched.", sourceIds: [] })), claims: [], missing: [] };
  }
  const gaps = [...new Set([...missing, ...analysis.missing, ...(!unique.length ? ["No external sources collected"] : [])])].slice(0, 20);
  return { ...analysis, policyVersion: INTELLIGENCE_POLICY, createdAt: new Date().toISOString(), sources: unique, actions, missing: gaps, status: unique.length && analysis.claims.length && !gaps.length && analysis.claims.every(claim => claim.status === "supported") ? "complete" : "provisional" };
}
