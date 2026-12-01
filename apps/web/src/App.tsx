import { useCallback, useEffect, useState } from "react";
import type { Business } from "@aou/shared";
import { api, getToken, setToken } from "./api";
import { Auth } from "./screens/Auth";
import { BusinessHome } from "./screens/BusinessHome";
import { BusinessList } from "./screens/BusinessList";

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
    <div className="shell">
      <header className="top">
        <strong onClick={() => setCurrent(null)} style={{ cursor: "pointer" }}>AI Marketing OS</strong>
        <button className="link" onClick={signOut}>Sign out</button>
      </header>
      <main>
        {current ? (
          <BusinessHome business={current} onBack={() => setCurrent(null)} />
        ) : (
          <BusinessList businesses={businesses} onOpen={setCurrent} onCreated={(b) => { setBusinesses((l) => [...(l ?? []), b]); setCurrent(b); }} />
        )}
      </main>
    </div>
  );
}
