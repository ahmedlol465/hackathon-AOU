import { useState, type FormEvent } from "react";
import { api, setToken, setUser } from "../api";
import { useAction } from "../hooks";
import { Icon } from "../ui";

export function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const { busy, error, run, clear } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => (mode === "login" ? api.login(email, password) : api.register(email, password, name)));
    if (r) { setToken(r.token); setUser(r.user); onDone(); }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="brandmark"><span className="logo"><Icon name="logo" size={18} /></span><span>AI Marketing OS</span></div>
        <div>
          <h1>Your AI marketing team, on autopilot.</h1>
          <p>Tell it about your business once. It builds the strategy, plans the calendar and writes the posts. You approve.</p>
          <ul className="auth-points">
            {["Brand interview in 5 minutes", "Strategy and 4-week calendar", "Posts with images, ready to review"].map((t) => (<li key={t}><span className="dot"><Icon name="check" size={14} /></span>{t}</li>))}
          </ul>
        </div>
        <small style={{ color: "#aab1d6" }}>You stay in control. Nothing is published without your approval.</small>
      </section>
      <section className="auth-panel">
        <div className="auth card">
          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="muted">{mode === "login" ? "Sign in to your account" : "Start with a free account"}</p>
          <form onSubmit={submit}>
            {mode === "register" && (<label>Your name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>)}
            <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            <label>Password<input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
            {error && <p role="alert" className="error">{error}</p>}
            <button style={{ width: "100%", marginTop: 8 }} disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
          </form>
          <p style={{ marginTop: 16 }}>
            <button className="link" onClick={() => { clear(); setMode(mode === "login" ? "register" : "login"); }}>
              {mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
            </button>
          </p>
        </div>
      </section>
    </div>
  );
}
