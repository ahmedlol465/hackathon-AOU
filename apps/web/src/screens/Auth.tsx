import { useState, type FormEvent } from "react";
import { api, setToken } from "../api";
import { useAction } from "../hooks";

export function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const { busy, error, run, clear } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => (mode === "login" ? api.login(email, password) : api.register(email, password, name)));
    if (r) { setToken(r.token); onDone(); }
  };

  return (
    <div className="auth card">
      <h1>AI Marketing OS</h1>
      <p className="muted">{mode === "login" ? "Sign in to your account" : "Create your account"}</p>
      <form onSubmit={submit}>
        {mode === "register" && (<label>Your name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>)}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      <button className="link" onClick={() => { clear(); setMode(mode === "login" ? "register" : "login"); }}>
        {mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </div>
  );
}
