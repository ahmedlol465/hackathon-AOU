import { useState, type ReactNode } from "react";
import type { Business } from "@aou/shared";
import type { Page } from "../shared/model/workspace";
import { Icon, Soon } from "../shared/ui";
import { NAV } from "./navigation";
import { t, useLanguage } from "../shared/i18n";

export function AppShell({ businesses, current, page, user, review, onNavigate, onPickBusiness, signOut, children }: {
  businesses: Business[] | null; current: Business | null; page: Page; user: { name: string; email: string } | null; review: number;
  onNavigate: (page: Page) => void; onPickBusiness: (value: string) => void; signOut: () => void; children: ReactNode;
}) {
  const [language, setLanguage] = useLanguage();
  const [drawer, setDrawer] = useState(false);
  const go = (next: Page) => { setDrawer(false); onNavigate(next); };
  const pickBusiness = (value: string) => { setDrawer(false); onPickBusiness(value); };
  const initial = (user?.name ?? "?").slice(0, 1).toUpperCase();
  const options = <>
    <option value="" disabled>{t(businesses?.length ? "Pick a business" : "No business yet")}</option>
    {(businesses ?? []).map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
    <option value="__new">{t("+ New business")}</option>
  </>;

  return <div className="app">
    <aside className={`sidebar${drawer ? " open" : ""}`}>
      <div className="side-head">
        <div className="brandmark"><span className="logo"><Icon name="logo" size={15} /></span><span>mysm<span className="brand-tag">{t("Manage your social media")}</span></span></div>
        <button className="icon-btn light drawer-close" onClick={() => setDrawer(false)} aria-label={t("Close menu")}><Icon name="x" size={16} /></button>
      </div>
      <select className="biz-select drawer-biz" aria-label={t("Current business")} value={current?.id ?? ""} onChange={(e) => pickBusiness(e.target.value)}>{options}</select>
      <nav className="side-nav" aria-label={t("Main")}>
        {NAV.map((item) => {
          const disabled = !current && item.key !== "dashboard" && item.key !== "business";
          return <button key={item.key} className={`side-item${page === item.key ? " active" : ""}`} disabled={disabled} title={disabled ? t("Pick a business first") : t(item.label)} onClick={() => go(item.key)}>
            <Icon name={item.icon} size={17} /><span className="grow">{t(item.label)}</span>
            {item.key === "studio" && review > 0 && <span className="pill-count" title={t("Posts waiting for review")}>{review}</span>}
          </button>;
        })}
      </nav>
      <div className="upgrade"><strong>{t("Upgrade to Pro")} <Soon /></strong><p>{t("More brands, more posts, team seats.")}</p><button disabled title={t("Coming soon")}>{t("Upgrade")}</button></div>
      <div className="side-foot">
        <span className="mini-avatar round">{initial}</span>
        <span className="grow side-user"><strong>{user?.name ?? t("Account")}</strong><small>{user?.email ?? ""}</small></span>
        <button className="icon-btn light" onClick={signOut} title={t("Sign out")} aria-label={t("Sign out")}><Icon name="out" size={16} /></button>
      </div>
    </aside>
    {drawer && <button className="backdrop" onClick={() => setDrawer(false)} aria-label={t("Close menu")} tabIndex={-1} />}
    <div className="main">
      <div className="mobilebar">
        <button className="icon-btn" onClick={() => setDrawer(true)} aria-label={t("Open menu")}><Icon name="menu" size={18} /></button>
        <span className="brandmark"><span className="logo"><Icon name="logo" size={14} /></span><span>mysm</span></span>
        <span className="grow mobilebar-biz">{current?.name ?? ""}</span>
      </div>
      <header className="topbar">
        <label className="search" title={t("Search is coming soon")}><Icon name="search" size={15} /><input placeholder={t("Search anything...")} disabled aria-label={t("Search (coming soon)")} /><Soon /></label>
        <div className="top-right">
          <select className="biz-select" aria-label={t("Current business")} value={current?.id ?? ""} onChange={(e) => pickBusiness(e.target.value)}>{options}</select>
          <button className="icon-btn" onClick={() => setLanguage(language === "ar" ? "en" : "ar")} title={t("Change language")} aria-label={t("Change language")}>{language === "ar" ? "EN" : "ع"}</button>
          <button className="icon-btn" disabled title={t("Notifications (coming soon)")} aria-label={t("Notifications (coming soon)")}><Icon name="bell" size={17} /></button>
          <button className="user-chip" onClick={() => go("settings")} title={t("Account settings")}><span className="mini-avatar round">{initial}</span><span className="hide-sm">{user?.name ?? t("Account")}</span></button>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  </div>;
}
