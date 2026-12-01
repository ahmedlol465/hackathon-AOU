import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { api, getToken, getUser, setToken, setUser } from "./api";
import { Auth } from "./screens/Auth";
import { BusinessHome, type Progress, type Tab } from "./screens/BusinessHome";
import { BusinessList } from "./screens/BusinessList";
import { Icon } from "./ui";

export function App() {
  const [authed, setAuthed] = useState(!!getToken());
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [current, setCurrent] = useState<Business | null>(null);
  const [tab, setTab] = useState<Tab>("brand");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [review, setReview] = useState(0);

  const auto = useRef(false);
  const load = useCallback(async () => {
    try {
      const l = await api.listBusinesses();
      setBusinesses(l);
      if (!auto.current && l.length === 1) { auto.current = true; setCurrent(l[0]!); }
    } catch { setToken(null); setAuthed(false); }
  }, []);
  useEffect(() => { if (authed) void load(); }, [authed, load]);

  // Posts waiting for the owner's review, shown as a badge on the Posts link.
  useEffect(() => {
    if (!current) { setReview(0); return; }
    let live = true;
    void api.posts(current.id).then((p) => { if (live) setReview(p.filter((x) => x.status === "draft_ready").length); }, () => undefined);
    return () => { live = false; };
  }, [current, tab]);

  if (!authed) return <Auth onDone={() => setAuthed(true)} />;
  const signOut = () => { setToken(null); setUser(null); setAuthed(false); setCurrent(null); setBusinesses(null); setProgress(null); };
  const open = (b: Business | null, t: Tab = "brand") => { setCurrent(b); setTab(t); setProgress(null); };
  const user = getUser();
  const done = progress ? [progress.profile, progress.strategyApproved, progress.calendarApproved].filter(Boolean).length : 0;

  const steps: [Tab, string, boolean][] = [
    ["brand", "Brand interview", !!progress?.profile],
    ["strategy", "Strategy", !!progress?.strategyApproved],
    ["calendar", "Calendar", !!progress?.calendarApproved],
    ["posts", "Posts", false],
  ];
  const go = (t: Tab) => () => setTab(t);

  return (
    <div className="app">
      <aside className="sidebar" aria-label="Sidebar">
        <button className="brandmark" onClick={() => open(null)} aria-label="Home">
          <span className="logo"><Icon name="logo" size={16} /></span><span>aou</span>
        </button>

        <nav className="side-scroll">
          <p className="side-label">Businesses</p>
          <ul className="side-list">
            {(businesses ?? []).map((b) => (
              <li key={b.id}>
                <button className={`side-item${current?.id === b.id ? " active" : ""}`} onClick={() => open(b)}>
                  <span className="mini-avatar">{b.name.slice(0, 1).toUpperCase()}</span><span className="grow">{b.name}</span>
                </button>
              </li>
            ))}
            <li><button className="side-item add" onClick={() => open(null)}><Icon name="plus" size={16} /> <span className="grow">New business</span></button></li>
          </ul>

          {current && (
            <>
              <p className="side-label">Setup <span className="side-count">{done} of 3 done</span></p>
              <div className="side-progress" aria-hidden="true"><i style={{ width: `${(done / 3) * 100}%` }} /></div>
              <ul className="side-list">
                {steps.map(([k, label, ok], i) => (
                  <li key={k}>
                    <button className={`side-item${tab === k ? " active" : ""}`} onClick={go(k)}>
                      <span className={`side-num${ok ? " ok" : ""}`}>{ok ? <Icon name="check" size={12} /> : i + 1}</span>
                      <span className="grow">{label}</span>
                      {k === "posts" && review > 0 && <span className="pill-count" title="Posts waiting for review">{review}</span>}
                    </button>
                  </li>
                ))}
              </ul>

              <p className="side-label">Quick links</p>
              <ul className="side-list">
                <li><button className="side-item" onClick={() => open(null)}><Icon name="grid" size={16} /><span className="grow">Dashboard</span></button></li>
                <li><button className={`side-item${tab === "calendar" ? " active" : ""}`} onClick={go("calendar")}><Icon name="cal" size={16} /><span className="grow">Calendar</span></button></li>
                <li><button className="side-item" onClick={go("posts")}><Icon name="image" size={16} /><span className="grow">Posts and images</span></button></li>
                <li><button className={`side-item${tab === "settings" ? " active" : ""}`} onClick={go("settings")}><Icon name="user" size={16} /><span className="grow">Settings</span></button></li>
              </ul>
            </>
          )}
        </nav>

        <div className="side-foot">
          <div className="side-user">
            <span className="mini-avatar round">{(user?.name ?? "?").slice(0, 1).toUpperCase()}</span>
            <span className="grow"><strong>{user?.name ?? "Account"}</strong><small>{user?.email ?? ""}</small></span>
          </div>
          <button className="side-item" onClick={signOut} aria-label="Sign out"><Icon name="out" size={16} /><span className="grow hide-sm">Sign out</span></button>
        </div>
      </aside>

      <main className="content">
        <div className="page">
          {current ? (
            <BusinessHome key={current.id} business={current} tab={tab} setTab={setTab} progress={progress} setProgress={setProgress} onSignOut={signOut} />
          ) : (
            <BusinessList businesses={businesses} onOpen={(b) => open(b)} onCreated={(b) => { setBusinesses((l) => [...(l ?? []), b]); open(b); }} />
          )}
        </div>
      </main>
    </div>
  );
}
