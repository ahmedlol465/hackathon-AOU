import { authApi } from "./auth.api";
import { t } from "../../shared/i18n";
import { useState, type FormEvent } from "react";
import { setToken, setUser } from "../../shared/auth/session";
import { useAction } from "../../shared/hooks/useAction";
import { Icon, Soon } from "../../shared/ui";

const POINTS = [
  "Intelligent strategy and planning",
  "Multi-agent content generation",
  "Brand-aware creative design",
  "You approve everything before it goes out",
];

export function Auth({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const { busy, error, run, clear } = useAction();

  const [requested, setRequested] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === "forgot") {
      const asked = await run(() => authApi.forgotPassword(email));
      if (asked) setRequested(true);
      return;
    }
    const r = await run(() => (mode === "login" ? authApi.login(email, password) : authApi.register(email, password, name)));
    if (r) { setToken(r.token); setUser(r.user); onDone(); }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="brandmark"><span className="logo"><Icon name="logo" size={15} /></span><span>mysm<span className="brand-tag">{t("Manage your social media")}</span></span></div>
        <div className="auth-hero-mid">
          <h1>{t("Your AI-Powered Marketing Team")}</h1>
          <p className="auth-tag">{t("Plan. Create. Grow.")}</p>
          <ul className="auth-points">
            {POINTS.map((point) => (<li key={point}><span className="dot"><Icon name="check" size={12} /></span>{t(point)}</li>))}
          </ul>
        </div>
        <div className="auth-bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </section>
      <section className="auth-panel">
        <div className="auth card">
          <h2>{t(mode === "forgot" ? "Reset your password" : mode === "login" ? "Welcome Back" : "Create your account")}</h2>
          <p className="muted">{t(mode === "forgot" ? "We will send a link to choose a new one." : mode === "login" ? "Sign in to your account" : "Tell the AI about your business once. It does the rest.")}</p>
          <form onSubmit={submit}>
            {mode === "register" && (<label>{t("Your name")}<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} /></label>)}
            <label>{t("Email")}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            {mode !== "forgot" && <label>{t("Password")}<input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>}
            {error && <p role="alert" className="error">{error}</p>}
            {requested && <p role="status" className="muted">If that address has an account, a reset link is on its way. Check the inbox, then come back here.</p>}
            <button className="block" disabled={busy}>{t(busy ? "Please wait..." : mode === "forgot" ? "Send reset link" : mode === "login" ? "Sign in" : "Create account")}</button>
          </form>
          <div className="auth-alt">
            <span className="muted">{t("or continue with")}</span>
            <div className="auth-providers">
              <button className="secondary" disabled title="Coming soon">Google <Soon /></button>
              <button className="secondary" disabled title="Coming soon">Microsoft <Soon /></button>
            </div>
          </div>
          <p className="auth-switch">
            <button className="link" onClick={() => { clear(); setRequested(false); setMode(mode === "login" ? "register" : "login"); }}>
              {t(mode === "login" ? "Don't have an account? Create an account" : "Have an account? Sign in")}
            </button>
          </p>
          <p className="auth-switch">
            {mode === "forgot"
              ? <button className="link" onClick={() => { clear(); setRequested(false); setMode("login"); }}>{t("Back to sign in")}</button>
              : <button className="link" onClick={() => { clear(); setMode("forgot"); }}>{t("Forgot your password?")}</button>}
          </p>
        </div>
      </section>
    </div>
  );
}
