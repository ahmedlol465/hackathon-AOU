import { randomUUID } from "node:crypto";
import type { BrandProfile, Business, BusinessGraph, GraphEdge, GraphNode, GraphNodeType } from "@aou/shared";

const COUNTRIES: Record<string, string> = { EG: "Egypt", SA: "Saudi Arabia", AE: "United Arab Emirates", US: "United States", GB: "United Kingdom", DE: "Germany", FR: "France", TR: "Turkey", IN: "India", JO: "Jordan", KW: "Kuwait", MA: "Morocco" };
export const countryName = (code?: string) => (code ? COUNTRIES[code.toUpperCase()] ?? code.toUpperCase() : undefined);

const split = (s?: string) => (s ?? "").split(/[,;\n]| and /i).map((x) => x.trim()).filter((x) => x.length > 1 && x.length <= 80);

/**
 * Builds the business knowledge graph from the sign-up form and the AI-built brand profile.
 * Pure and deterministic: the LLM already did the understanding when it produced the profile,
 * so this step adds no cost and cannot fail on malformed model output.
 */
export function buildGraph(b: Business, profile: BrandProfile): BusinessGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const seen = new Map<string, string>();
  const node = (type: GraphNodeType, label: string): string => {
    const key = `${type}:${label.toLowerCase()}`;
    const known = seen.get(key);
    if (known) return known;
    const id = randomUUID();
    seen.set(key, id);
    nodes.push({ id, type, label });
    return id;
  };
  const link = (from: string, type: GraphNodeType, labels: string[], relation: string) => {
    for (const l of labels.slice(0, 6)) edges.push({ from, to: node(type, l), relation });
  };

  const root = node("business", b.name);
  link(root, "product", [...split(b.intake?.offerings), ...split(b.industry)], "sells");
  link(root, "audience", [...(profile.editedByOwner ? [] : split(b.intake?.audience)), ...(profile.audience ? [profile.audience.slice(0, 80)] : [])], "targets");
  link(root, "competitor", profile.competitors, "competes with");
  link(root, "goal", profile.goals, "aims for");
  link(root, "tone", [...(profile.editedByOwner ? [] : split(b.intake?.tone)), ...profile.tone], "speaks in");
  link(root, "value", profile.valueProps, "stands for");
  const place = countryName(b.country);
  if (place) link(root, "location", [place], "located in");
  return { nodes, edges };
}
