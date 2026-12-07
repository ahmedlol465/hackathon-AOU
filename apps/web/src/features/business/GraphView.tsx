import { businessApi } from "./business.api";
import { useEffect, useState } from "react";
import type { BusinessGraph, GraphNodeType } from "@aou/shared";

import { Icon, Soon } from "../../shared/ui";

const COLOR: Record<GraphNodeType, string> = { business: "#5b4bff", product: "#12a876", audience: "#e8890c", competitor: "#d6455d", goal: "#2b7de9", tone: "#9b59d0", value: "#0e9aa7", location: "#6b7280" };
import { t } from "../../shared/i18n";

const LEGEND: [GraphNodeType, string][] = [["product", "Sells"], ["audience", "Audience"], ["competitor", "Competitors"], ["goal", "Goals"], ["tone", "Tone"], ["value", "Values"], ["location", "Location"]];
const W = 640, H = 380;

/** Radial node/edge picture of what the AI knows about the business. */
export function GraphView({ businessId, version }: { businessId: string; version: unknown }) {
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
      <div className="card-head"><h3><Icon name="target" /> What the AI knows</h3><span className="muted small">{g.nodes.length} facts, {g.edges.length} links</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Knowledge graph of your business")} className="graph-svg">
        {g.edges.map((e, i) => { const a = pos.get(e.from), b = pos.get(e.to); return a && b ? <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#d9d7ee" strokeWidth="1.4" /> : null; })}
        {g.nodes.map((n) => {
          const p = pos.get(n.id)!;
          const label = n.label.length > 22 ? `${n.label.slice(0, 21)}...` : n.label;
          return (
            <g key={n.id} transform={`translate(${p.x},${p.y})`}>
              <circle r={n.type === "business" ? 17 : 8} fill={COLOR[n.type]} />
              <text y={n.type === "business" ? 32 : 22} textAnchor="middle" className="graph-label">{label}</text>
              <title>{`${n.type}: ${n.label}`}</title>
            </g>
          );
        })}
      </svg>
      <div className="graph-legend">{LEGEND.map(([kind, label]) => <span key={kind}><i style={{ background: COLOR[kind] }} />{t(label)}</span>)}<Soon>{t("Editing coming soon")}</Soon></div>
    </div>
  );
}
