import { useCallback, useEffect, useState } from "react";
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

  const load = useCallback(async () => {
    try { setBusinesses(await api.listBusinesses()); } catch { setToken(null); setAuthed(false); }
  }, []);
  useEffect(() => { if (authed) void load(); }, [authed, load]);

  if (!authed) return <Auth onDone={() => setAuthed(true)} />;
  const signOut = () => { setToken(null); setAuthed(false); setCurrent(null); setBusinesses(null); };

  return (
    <div className="app">
      <aside className="sidebar">
        <button className="brandmark" onClick={() => setCurrent(null)} aria-label="Home">
          <span className="logo"><Icon name="logo" size={18} /></span>
          <span>AI Marketing OS</span>
        </button>
        <nav className="nav nav-section" aria-label="Businesses">
          <p className="side-label">Workspace</p>
          <button className={current ? "" : "active"} onClick={() => setCurrent(null)}><Icon name="grid" /> Dashboard</button>
          <p className="side-label" style={{ marginTop: 16 }}>Your businesses</p>
          {(businesses ?? []).map((b) => (
            <button key={b.id} className={current?.id === b.id ? "active" : ""} onClick={() => setCurrent(b)}>
              <span className="avatar">{b.name.slice(0, 1).toUpperCase()}</span><span>{b.name}</span>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <button onClick={signOut}><Icon name="out" /> <span>Sign out</span></button>
        </div>
      </aside>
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
