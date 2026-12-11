import { z } from "zod";
import { audienceEvidence } from "./generation.js";
const text = z.string().trim().min(1).max(2000);
const list = z.array(text).max(20);
export const researchClaim = z.object({ claim: text, sourceIds: z.array(z.string()).max(20), status: z.enum(["supported", "contradicted", "unknown"]), reason: text });
export const researchAnalysis = z.object({
  market: z.object({ summary: text, opportunities: list, risks: list }),
  culture: z.object({ guidance: list, risks: list }),
  competitors: z.array(z.object({ name: z.string().min(1).max(200), findings: text, sourceIds: z.array(z.string()).max(20) })).max(10),
  claims: z.array(researchClaim).max(20), missing: list,
});
export const researchReport = researchAnalysis.extend({
  policyVersion: z.literal("adaptive-brand-v1"), createdAt: z.string().datetime(),
  status: z.enum(["complete", "provisional"]), sources: z.array(audienceEvidence).max(20),
  actions: z.array(z.object({ action: z.string(), reason: z.string(), at: z.string().datetime() })).max(12),
});
export type ResearchReport = z.infer<typeof researchReport>;
