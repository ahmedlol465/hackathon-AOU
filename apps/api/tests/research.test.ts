import { expect, it } from "vitest";
import { MockProvider } from "../src/providers/llm.js";
import { researchBrand } from "../src/modules/intelligence/research.js";
import type { Business } from "@aou/shared";

const business: Business = { id: "b", ownerId: "o", name: "Cafe", industry: "coffee", country: "EG", autoPublish: false, createdAt: "2026-12-11T00:00:00Z" };
const profile = { summary: "Neighborhood cafe", audience: "Students", tone: ["warm"], valueProps: ["Quiet seating"], competitors: ["Owner alternative"], goals: ["Visits"], colors: [] };
const source = { id: "s1", url: "https://example.com/coffee", observation: "The local competitor publishes its menu and coffee products.", observedAt: business.createdAt };
const claim = { claim: "Menu available", sourceIds: ["s1"], status: "supported", reason: "The excerpt describes a menu" };
const analysis = { market: { summary: "Local coffee options", opportunities: ["Explain the seating offer"], risks: [] }, culture: { guidance: ["Confirm language preference"], risks: [] }, competitors: [], claims: [claim], missing: [] };
it("plans bounded research before analysis, validates citations and records the critic", async () => {
  let queries = 0;
  const llm = new MockProvider(messages => {
    const system = messages[0]!.content;
    if (system.includes("brand research lead")) return JSON.stringify({ queries: [{ query: "Cafe alternatives in Egypt", purpose: "competitors", reason: "Owner named an alternative" }], missing: [] });
    if (system.includes("independent evidence critic")) return JSON.stringify({ claims: [claim], missing: [] });
    return JSON.stringify(analysis);
  });
  const report = await researchBrand(llm, business, profile, { collect: async () => { queries++; return [source]; } });
  expect(queries).toBe(1); expect(report.status).toBe("complete");
  expect(report.actions.map(action => action.action)).toEqual(["search_competitors", "analyse", "verify"]);
  expect(report.sources[0]?.id).toBe("s1");
});
it("never calls unsupported source references verified and fails explicitly to a provisional report", async () => {
  const llm = new MockProvider(messages => messages[0]!.content.includes("independent evidence critic") ? JSON.stringify({ claims: [{ ...claim, sourceIds: ["invented"] }], missing: [] }) : JSON.stringify(analysis));
  const report = await researchBrand(llm, business, profile);
  expect(report.status).toBe("provisional"); expect(report.claims[0]?.status).toBe("unknown");
  expect(report.claims[0]?.sourceIds).toEqual([]);
  const failed = await researchBrand({ complete: async () => { throw new Error("429"); } }, business, profile);
  expect(failed.status).toBe("provisional"); expect(failed.missing.join(" ")).toContain("unavailable");
  expect(failed.competitors[0]).toMatchObject({ name: "Owner alternative", sourceIds: [] });
});
