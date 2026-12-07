import { useI18n } from "../../shared/i18n";
import { businessApi } from "./business.api";
import { useEffect, useState } from "react";
import type { BusinessGraph, GraphNodeType } from "@aou/shared";

import { Icon, Soon } from "../../shared/ui";

const COLOR: Record<GraphNodeType, string> = { business: "#265d48", product: "#607c36", audience: "#a66a24", competitor: "#b5472b", goal: "#45676a", tone: "#626447", value: "#62805c", location: "#737b6c" };
const LEGEND: [GraphNodeType, string][] = [["product", "Sells"], ["audience", "Audience"], ["competitor", "Competitors"], ["goal", "Goals"], ["tone", "Tone"], ["value", "Values"], ["location", "Location"]];
const W = 640, H = 380;

/** Radial node/edge picture of what the AI knows about the business. */
export function GraphView({ businessId, version }: { businessId: string; version: unknown }) {
  const { tx } = useI18n();
  const [g, setG] = useState<BusinessGraph | null>(null);
  useEffect(() => { let off = false; void businessApi.graph(businessId).then((x) => { if (!off) setG(x); }, () => { if (!off) setG(null); }); return () => { off = true; }; }, [businessId, version]);
  if (!g) return null;

  const root = g.nodes.find((n) => n.type === "business")!;
  const others = g.nodes.filter((n) => n !== root);
  const pos = new Map<string, { x: number; y: number }>([[root.id, { x: W / 2, y: H / 2 }]]);
  others.forEach((n, i) => {
    const a = (i / others.length) * Math.PI * 2 - Math.PI / 2;
    const ring = i % 2 === 0 ? 1 : 0.78;
    pos.set(n.id, { x: W / 2 + Math.cos(a) * (W / 2 - 80) * ring, y: H / 2 + Math.sin(a) * (H / 2 - 34) * ring });
  });

  return (
    <div className="card graph-card">
      <div className="card-head"><h3><Icon name="target" />{tx("What the AI knows")}</h3><span className="muted small">{tx("{facts} facts, {links} links", { facts: g.nodes.length, links: g.edges.length })}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tx("Knowledge graph of your business")} className="graph-svg">
        {g.edges.map((e, i) => { const a = pos.get(e.from), b = pos.get(e.to); return a && b ? <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#d9d7ee" strokeWidth="1.4" /> : null; })}
        {g.nodes.map((n) => {
          const p = pos.get(n.id)!;
          const label = n.label.length > 22 ? `${n.label.slice(0, 21)}...` : n.label;
          return (
            <g key={n.id} transform={`translate(${p.x},${p.y})`}>
              <circle r={n.type === "business" ? 17 : 8} fill={COLOR[n.type]} />
              <text y={n.type === "business" ? 32 : 22} textAnchor="middle" className="graph-label">{label}</text>
              <title>{tx("{v0}: {v1}", { v0: n.type, v1: n.label })}</title>
            </g>
          );
        })}
      </svg>
      <div className="graph-legend">{LEGEND.map(([t, l]) => <span key={t}><i style={{ background: COLOR[t] }} />{tx(l)}</span>)}<Soon>{tx("Editing coming soon")}</Soon></div>
    </div>
  );
}
