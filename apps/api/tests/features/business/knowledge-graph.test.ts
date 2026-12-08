import { describe, expect, it } from "vitest";
import type { Business } from "@aou/shared";
import { buildGraph } from "../../../src/modules/business/knowledge-graph.js";

const profile = { summary: "s", audience: "students nearby", tone: ["warm"], valueProps: ["local roast"], competitors: ["Starbucks"], goals: ["more visits"], colors: [] };
const biz: Business = { id: "b", ownerId: "o", name: "Cafe Luna", industry: "coffee shop", country: "EG", createdAt: "x", autoPublish: false, intake: { offerings: "latte, croissant", audience: "remote workers", tone: "warm, playful" } };

describe("buildGraph", () => {
  it("links the business to what it sells, targets, competes with and where it is", () => {
    const g = buildGraph(biz, profile);
    const label = (id: string) => g.nodes.find((n) => n.id === id)!.label;
    const rel = (r: string) => g.edges.filter((e) => e.relation === r).map((e) => label(e.to));
    expect(g.nodes.filter((n) => n.type === "business")).toHaveLength(1);
    expect(rel("sells")).toEqual(expect.arrayContaining(["latte", "croissant", "coffee shop"]));
    expect(rel("targets")).toEqual(expect.arrayContaining(["remote workers", "students nearby"]));
    expect(rel("competes with")).toEqual(["Starbucks"]);
    expect(rel("located in")).toEqual(["Egypt"]);
  });

  it("dedupes repeated labels and every edge points at a real node", () => {
    const g = buildGraph({ ...biz, intake: { tone: "warm" } }, profile);
    expect(g.nodes.filter((n) => n.type === "tone" && n.label === "warm")).toHaveLength(1);
    const ids = new Set(g.nodes.map((n) => n.id));
    expect(g.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
  });
});
