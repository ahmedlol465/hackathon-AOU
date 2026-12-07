import { useI18n } from "../shared/i18n";
import { useState, type ReactNode } from "react";
import type { Business } from "@aou/shared";
import type { Page } from "../shared/model/workspace";
import { Icon, Soon } from "../shared/ui";
import { NAV } from "./navigation";
import { LanguageSwitcher } from "../shared/i18n/LanguageSwitcher";

export function AppShell({ businesses, current, page, user, review, onNavigate, onPickBusiness, signOut, children }: {
  businesses: Business[] | null; current: Business | null; page: Page; user: { name: string; email: string } | null; review: number;
  onNavigate: (page: Page) => void; onPickBusiness: (value: string) => void; signOut: () => void; children: ReactNode;
}) {
  const { tx } = useI18n();
  const [drawer, setDrawer] = useState(false);
  const go = (next: Page) => { setDrawer(false); onNavigate(next); };
  const pickBusiness = (value: string) => { setDrawer(false); onPickBusiness(value); };
  const initial = (user?.name ?? "?").slice(0, 1).toUpperCase();
  const options = <>
    <option value="" disabled>{businesses?.length ? tx("Pick a business") : tx("No business yet")}</option>
    {(businesses ?? []).map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
    <option value="__new">{tx("+ New business")}</option>
  </>;

  return <div className="app">
    <aside className={`sidebar${drawer ? " open" : ""}`}>
      <div className="side-head">
        <div className="brandmark"><span className="logo"><Icon name="logo" size={15} /></span><span>mysm<span className="brand-tag">{tx("Manage your social media")}</span></span></div>
        <button className="icon-btn light drawer-close" onClick={() => setDrawer(false)} aria-label={tx("Close menu")}><Icon name="x" size={16} /></button>
      </div>
      <select className="biz-select drawer-biz" aria-label={tx("Current business")} value={current?.id ?? ""} onChange={(e) => pickBusiness(e.target.value)}>{options}</select>
      <LanguageSwitcher />
      <nav className="side-nav" aria-label={tx("Main")}>
        {NAV.map((item) => {
          const disabled = !current && item.key !== "dashboard" && item.key !== "business";
          return <button key={item.key} className={`side-item${page === item.key ? " active" : ""}`} disabled={disabled} title={disabled ? tx("Pick a business first") : tx(item.label)} onClick={() => go(item.key)}>
            <Icon name={item.icon} size={17} /><span className="grow">{tx(item.label)}</span>
            {item.key === "studio" && review > 0 && <span className="pill-count" title={tx("Posts waiting for review")}>{review}</span>}
          </button>;
        })}
      </nav>
      <div className="upgrade"><strong>{tx("Upgrade to Pro")} <Soon /></strong><p>{tx("More brands, more posts, team seats.")}</p><button disabled title={tx("Coming soon")}>{tx("Upgrade")}</button></div>
      <div className="side-foot">
        <span className="mini-avatar round">{initial}</span>
        <span className="grow side-user"><strong>{user?.name ?? tx("Account")}</strong><small>{user?.email ?? ""}</small></span>
        <button className="icon-btn light" onClick={signOut} title={tx("Sign out")} aria-label={tx("Sign out")}><Icon name="out" size={16} /></button>
      </div>
    </aside>
    {drawer && <button className="backdrop" onClick={() => setDrawer(false)} aria-label={tx("Close menu")} tabIndex={-1} />}
    <div className="main">
      <div className="mobilebar">
        <button className="icon-btn" onClick={() => setDrawer(true)} aria-label={tx("Open menu")}><Icon name="menu" size={18} /></button>
        <span className="brandmark"><span className="logo"><Icon name="logo" size={14} /></span><span>mysm</span></span>
        <span className="grow mobilebar-biz">{current?.name ?? ""}</span>
      </div>
      <header className="topbar">
        <label className="search" title={tx("Search is coming soon")}><Icon name="search" size={15} /><input placeholder={tx("Search anything...")} disabled aria-label={tx("Search (coming soon)")} /><Soon /></label>
        <div className="top-right">
          <LanguageSwitcher />
          <select className="biz-select" aria-label={tx("Current business")} value={current?.id ?? ""} onChange={(e) => pickBusiness(e.target.value)}>{options}</select>
          <button className="icon-btn" disabled title={tx("Notifications (coming soon)")} aria-label={tx("Notifications (coming soon)")}><Icon name="bell" size={17} /></button>
          <button className="user-chip" onClick={() => go("settings")} title={tx("Account settings")}><span className="mini-avatar round">{initial}</span><span className="hide-sm">{user?.name ?? tx("Account")}</span></button>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  </div>;
}
