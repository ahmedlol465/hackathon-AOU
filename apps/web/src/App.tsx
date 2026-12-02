import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { api, getToken, getUser, setToken, setUser } from "./api";
import { useBusinessData, type Page } from "./data";
import { Auth } from "./screens/Auth";
import { Analytics } from "./screens/Analytics";
import { Business as BusinessPage } from "./screens/Business";
import { BusinessList } from "./screens/BusinessList";
import { CalendarPage } from "./screens/Calendar";
import { Dashboard } from "./screens/Dashboard";
import { Media } from "./screens/Media";
import { Settings } from "./screens/Settings";
import { Strategy as StrategyPage } from "./screens/Strategy";
import { Studio } from "./screens/studio/Studio";
import { Icon, Soon } from "./ui";

const NAV: { key: Page; label: string; icon: string }[] = [
  { key: "dashboard", label: "Dashboard", icon: "grid" },
  { key: "business", label: "My Business", icon: "store" },
  { key: "strategy", label: "Strategy", icon: "target" },
  { key: "studio", label: "Content Studio", icon: "wand" },
  { key: "calendar", label: "Calendar", icon: "cal" },
  { key: "media", label: "Media", icon: "image" },
  { key: "analytics", label: "Analytics", icon: "chart" },
  { key: "settings", label: "Settings", icon: "gear" },
];

export function App() {
  const [authed, setAuthed] = useState(!!getToken());
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [current, setCurrent] = useState<Business | null>(null);
  const [page, setPage] = useState<Page>("dashboard");
  const [drawer, setDrawer] = useState(false);
  const { d, refresh } = useBusinessData(current);
  const user = getUser();

  const auto = useRef(false);
  const load = useCallback(async () => {
    try {
      const l = await api.listBusinesses();
      setBusinesses(l);
      if (!auto.current && l.length === 1) { auto.current = true; setCurrent(l[0]!); }
    } catch { setToken(null); setUser(null); setAuthed(false); }
  }, []);
  useEffect(() => { if (authed) void load(); }, [authed, load]);

  if (!authed) return <Auth onDone={() => setAuthed(true)} />;

  const signOut = () => { setToken(null); setUser(null); setAuthed(false); setCurrent(null); setBusinesses(null); setPage("dashboard"); };
  const go = (p: Page) => { setPage(p); setDrawer(false); };
  const pickBusiness = (v: string) => {
    setDrawer(false);
    if (v === "__new") { setCurrent(null); setPage("dashboard"); return; }
    setCurrent((businesses ?? []).find((x) => x.id === v) ?? null);
  };
  const review = d.posts.filter((p) => p.status === "draft_ready").length;
  const initial = (user?.name ?? "?").slice(0, 1).toUpperCase();
  const bizOptions = (
    <>
      <option value="" disabled>{businesses?.length ? "Pick a business" : "No business yet"}</option>
      {(businesses ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      <option value="__new">+ New business</option>
    </>
  );

  return (
    <div className="app">
      <aside className={`sidebar${drawer ? " open" : ""}`}>
        <div className="side-head">
          <div className="brandmark"><span className="logo"><Icon name="logo" size={15} /></span><span>mysm<span className="brand-tag">Manage your social media</span></span></div>
          <button className="icon-btn light drawer-close" onClick={() => setDrawer(false)} aria-label="Close menu"><Icon name="x" size={16} /></button>
        </div>
        <select className="biz-select drawer-biz" aria-label="Current business" value={current?.id ?? ""} onChange={(e) => pickBusiness(e.target.value)}>{bizOptions}</select>
        <nav className="side-nav" aria-label="Main">
          {NAV.map((n) => {
            const disabled = !current && n.key !== "dashboard" && n.key !== "business";
            return (
              <button key={n.key} className={`side-item${page === n.key ? " active" : ""}`} disabled={disabled} title={disabled ? "Pick a business first" : n.label} onClick={() => go(n.key)}>
                <Icon name={n.icon} size={17} /><span className="grow">{n.label}</span>
                {n.key === "studio" && review > 0 && <span className="pill-count" title="Posts waiting for review">{review}</span>}
              </button>
            );
          })}
        </nav>
        <div className="upgrade">
          <strong>Upgrade to Pro <Soon /></strong>
          <p>More brands, more posts, team seats.</p>
          <button disabled title="Coming soon">Upgrade</button>
        </div>
        <div className="side-foot">
          <span className="mini-avatar round">{initial}</span>
          <span className="grow side-user"><strong>{user?.name ?? "Account"}</strong><small>{user?.email ?? ""}</small></span>
          <button className="icon-btn light" onClick={signOut} title="Sign out" aria-label="Sign out"><Icon name="out" size={16} /></button>
        </div>
      </aside>
      {drawer && <button className="backdrop" onClick={() => setDrawer(false)} aria-label="Close menu" tabIndex={-1} />}

      <div className="main">
        <div className="mobilebar">
          <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="Open menu"><Icon name="menu" size={18} /></button>
          <span className="brandmark"><span className="logo"><Icon name="logo" size={14} /></span><span>mysm</span></span>
          <span className="grow mobilebar-biz">{current?.name ?? ""}</span>
        </div>
        <header className="topbar">
          <label className="search" title="Search is coming soon">
            <Icon name="search" size={15} />
            <input placeholder="Search anything..." disabled aria-label="Search (coming soon)" />
            <Soon />
          </label>
          <div className="top-right">
            <select
              className="biz-select"
              aria-label="Current business"
              value={current?.id ?? ""}
              onChange={(e) => pickBusiness(e.target.value)}
            >{bizOptions}</select>
            <button className="icon-btn" disabled title="Notifications (coming soon)" aria-label="Notifications (coming soon)"><Icon name="bell" size={17} /></button>
            <button className="user-chip" onClick={() => go("settings")} title="Account settings">
              <span className="mini-avatar round">{initial}</span><span className="hide-sm">{user?.name ?? "Account"}</span>
            </button>
          </div>
        </header>

        <main className="content">
          {!current ? (
            <BusinessList
              businesses={businesses}
              onOpen={(b) => { setCurrent(b); setPage("dashboard"); }}
              onCreated={(b) => { setBusinesses((l) => [...(l ?? []), b]); setCurrent(b); setPage("business"); }}
            />
          ) : (
            <>
              {page === "dashboard" && <Dashboard name={user?.name ?? "there"} business={current} d={d} go={go} />}
              {page === "business" && <BusinessPage business={current} d={d} refresh={refresh} go={go} />}
              {page === "strategy" && <StrategyPage business={current} d={d} refresh={refresh} go={go} />}
              {page === "studio" && <Studio business={current} d={d} refresh={refresh} go={go} />}
              {page === "calendar" && <CalendarPage business={current} d={d} refresh={refresh} go={go} />}
              {page === "media" && <Media d={d} refresh={refresh} go={go} />}
              {page === "analytics" && <Analytics business={current} />}
              {page === "settings" && <Settings business={current} onRedo={() => go("business")} onSignOut={signOut} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
