import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { api, getToken, setToken } from "./api";
import { Auth } from "./screens/Auth";
import { BusinessHome } from "./screens/BusinessHome";
import { BusinessList } from "./screens/BusinessList";
import { Icon } from "./ui";

export function App() {
  const [authed, setAuthed] = useState(!!getToken());
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [current, setCurrent] = useState<Business | null>(null);

  const auto = useRef(false);
  const load = useCallback(async () => {
    try {
      const l = await api.listBusinesses();
      setBusinesses(l);
      if (!auto.current && l.length === 1) { auto.current = true; setCurrent(l[0]!); }
    } catch { setToken(null); setAuthed(false); }
  }, []);
  useEffect(() => { if (authed) void load(); }, [authed, load]);

  if (!authed) return <Auth onDone={() => setAuthed(true)} />;
  const signOut = () => { setToken(null); setAuthed(false); setCurrent(null); setBusinesses(null); };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brandmark" onClick={() => setCurrent(null)} aria-label="Home">
          <span className="logo"><Icon name="logo" size={18} /></span>
          <span>aou</span>
        </button>
        <nav className="crumbs" aria-label="Businesses">
          <button className={current ? "crumb" : "crumb active"} onClick={() => setCurrent(null)}>Dashboard</button>
          {(businesses ?? []).map((b) => (
            <button key={b.id} className={current?.id === b.id ? "crumb active" : "crumb"} onClick={() => setCurrent(b)}>{b.name}</button>
          ))}
        </nav>
        <button className="secondary" onClick={signOut} aria-label="Sign out"><Icon name="out" /> <span className="hide-sm">Sign out</span></button>
      </header>
      <main className="content">
        <div className="page">
          {current ? (
            <BusinessHome key={current.id} business={current} />
          ) : (
            <BusinessList businesses={businesses} onOpen={setCurrent} onCreated={(b) => { setBusinesses((l) => [...(l ?? []), b]); setCurrent(b); }} />
          )}
        </div>
      </main>
    </div>
  );
}
