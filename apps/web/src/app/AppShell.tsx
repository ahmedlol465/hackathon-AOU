import { useEffect, useState, type ReactNode } from "react";
import type { Business, Post } from "@aou/shared";
import { useI18n } from "../shared/i18n";
import { LanguageSwitcher } from "../shared/i18n/LanguageSwitcher";
import { Icon } from "../shared/ui";
import { Brand } from "../shared/ui/Brand";
import { PostStatus } from "../shared/ui/PostStatus";
import { WORKING, type Page } from "../shared/model/workspace";
import { useReveal, useScrolledTopbar } from "../shared/motion/use-reveal";
import { NAV } from "./navigation";

export function AppShell({ businesses, current, page, user, review, posts = [], onNavigate, onPickBusiness, onOpenPost, signOut, children }: {
  businesses: Business[] | null; current: Business | null; page: Page; user: { name: string; email: string } | null; review: number; posts?: Post[];
  onNavigate: (page: Page) => void; onPickBusiness: (value: string) => void; onOpenPost?: (id: string) => void; signOut: () => void; children: ReactNode;
}) {
  const { tx } = useI18n();
  const [drawer, setDrawer] = useState(false);
  useReveal(page);
  useScrolledTopbar();
  const active = posts.filter(post => WORKING.has(post.status));
  // The content column is the scroller, so a route change has to start it at the top.
  // scrollTo is not on every Element (jsdom, older engines), so fall back to scrollTop.
  useEffect(() => {
    const main = document.querySelector<HTMLElement>(".main");
    if (!main) return;
    if (typeof main.scrollTo === "function") main.scrollTo({ top: 0 });
    else main.scrollTop = 0;
  }, [page]);
  useEffect(() => { if (!drawer) return; const close = (event: KeyboardEvent) => { if (event.key === "Escape") setDrawer(false); }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close); }, [drawer]);
  const go = (next: Page) => { setDrawer(false); onNavigate(next); };
  const options = <><option value="" disabled>{tx("Pick a business")}</option>{businesses?.map(business => <option key={business.id} value={business.id}>{business.name}</option>)}<option value="__new">{tx("+ New business")}</option></>;
  const businessPicker = (className: string) => <select className={className} aria-label={tx("Current business")} value={current?.id ?? ""} onChange={event => { setDrawer(false); onPickBusiness(event.target.value); }}>{options}</select>;
  return <div className="app">
    <aside className={`sidebar${drawer ? " open" : ""}`} aria-label={tx("Workspace navigation")}>
      <div className="side-head"><Brand /><button className="icon-btn light drawer-close" onClick={() => setDrawer(false)} aria-label={tx("Close menu")}><Icon name="x" /></button></div>
      {businessPicker("biz-select drawer-biz")}
      <div className="side-section-label">{tx("Your workspace")}</div>
      <nav className="side-nav" aria-label={tx("Main")}>{NAV.map(item => <button key={item.key} className={`side-item${page === item.key ? " active" : ""}`} disabled={!current && item.key !== "dashboard" && item.key !== "business"} aria-current={page === item.key ? "page" : undefined} onClick={() => go(item.key)} title={tx(item.label)}><Icon name={item.icon} size={17} /><span className="grow">{tx(item.label)}</span>{item.key === "studio" && review > 0 && <span className="pill-count" aria-label={tx("Posts waiting for review")}>{review}</span>}</button>)}</nav>
      <div className="side-foot"><span className="mini-avatar">{user?.name.slice(0, 1) ?? "?"}</span><span className="grow side-user"><strong>{user?.name ?? tx("Account")}</strong><small dir="ltr">{user?.email}</small></span><button className="icon-btn light" onClick={signOut} aria-label={tx("Sign out")} title={tx("Sign out")}><Icon name="out" size={16} /></button></div>
    </aside>
    {drawer && <button className="backdrop" onClick={() => setDrawer(false)} aria-label={tx("Close menu")} />}
    <div className="main"><div className="mobilebar"><button className="icon-btn" onClick={() => setDrawer(true)} aria-label={tx("Open menu")} aria-expanded={drawer}><Icon name="menu" /></button><Brand compact /><span className="mobilebar-biz">{current?.name}</span></div>
      <header className="topbar"><div className="breadcrumb"><span>Sanad</span><span aria-hidden="true">/</span><strong>{tx(NAV.find(item => item.key === page)?.label ?? "Your workspace")}</strong></div><div className="top-right">
        <details className="activity-menu"><summary><i className={`activity-dot${active.length ? " active" : ""}`} aria-hidden="true" />{active.length ? tx("{count} active generations", { count: active.length }) : tx("Generation activity")}</summary><div className="activity-list">{posts.length ? [...posts].reverse().slice(0, 8).map(post => <button key={post.id} onClick={event => { onOpenPost?.(post.id); event.currentTarget.closest("details")?.removeAttribute("open"); }}><span>{post.request}</span><PostStatus status={post.status} /></button>) : <p className="muted">{tx("No generations yet.")}</p>}</div></details>
        <LanguageSwitcher />{businessPicker("biz-select")}<button className="user-chip" onClick={() => go("settings")} aria-label={tx("Account settings")}><span className="mini-avatar">{user?.name.slice(0, 1) ?? "?"}</span></button>
      </div></header><main className="content" id="main-content" key={page}>{children}</main>
    </div>
  </div>;
}
