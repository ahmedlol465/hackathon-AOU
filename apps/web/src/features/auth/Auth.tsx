import { useI18n } from "../../shared/i18n";
import { authApi } from "./auth.api";
import { useId, useState, type FormEvent } from "react";
import { setToken, setUser } from "../../shared/auth/session";
import { useAction } from "../../shared/hooks/useAction";
import { Icon, Soon } from "../../shared/ui";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { loginInput, registerInput } from "@aou/shared";

const POINTS = [
  "Intelligent strategy and planning",
  "Multi-agent content generation",
  "Brand-aware creative design",
  "You approve everything before it goes out",
];

export function Auth({ onDone }: { onDone: () => void }) {
  const { tx } = useI18n();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [validation, setValidation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const passwordId = useId();
  const { busy, error, run, clear } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = (mode === "login" ? loginInput : registerInput).safeParse({ email, password, name });
    if (!parsed.success) { setValidation(mode === "register" && password.length < 8 ? tx("Use a password with at least 8 characters.") : tx("Enter a valid email and complete the required fields.")); return; }
    setValidation("");
    const r = await run(() => (mode === "login" ? authApi.login(email.trim(), password) : authApi.register(email.trim(), password, name.trim())));
    if (r) { setToken(r.token); setUser(r.user); onDone(); }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="brandmark"><span className="logo"><Icon name="logo" size={15} /></span><span>mysm<span className="brand-tag">{tx("Manage your social media")}</span></span></div>
        <div className="auth-hero-mid">
          <h1>{tx("Plan your campaigns. Create content that fits your audience.")}</h1>
          <p className="auth-tag">{tx("Plan. Create. Grow.")}</p>
          <ul className="auth-points">
            {POINTS.map((t) => (<li key={t}><span className="dot"><Icon name="check" size={12} /></span>{tx(t)}</li>))}
          </ul>
        </div>
        <div className="auth-bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </section>
      <section className="auth-panel">
        <LanguageSwitcher />
        <div className="auth card">
          <h2>{mode === "login" ? tx("Welcome Back") : tx("Create your account")}</h2>
          <p className="muted">{mode === "login" ? tx("Sign in to your account") : tx("Tell the AI about your business once. It does the rest.")}</p>
          <form onSubmit={submit} noValidate>
            {mode === "register" && (<label>{tx("Your name")}<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} /></label>)}
            <label>{tx("Email")}<input type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} /></label>
            <label htmlFor={passwordId}>{tx("Password")}</label>
            <div className="password-field">
              <input id={passwordId} type={showPassword ? "text" : "password"} dir="ltr" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : 1} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" className="secondary password-toggle" aria-label={showPassword ? tx("Hide password") : tx("Show password")} title={showPassword ? tx("Hide password") : tx("Show password")} aria-controls={passwordId} aria-pressed={showPassword} onClick={() => setShowPassword((show) => !show)}><Icon name={showPassword ? "eye-off" : "eye"} size={20} /></button>
            </div>
            {mode === "register" && <p className="muted small">{tx("Use at least 8 characters. Choose a password you do not use elsewhere.")}</p>}
            {validation && <p role="alert" className="error">{validation}</p>}
            {error && <p role="alert" className="error">{error}</p>}
            <button className="block" disabled={busy}>{busy ? tx("Please wait...") : mode === "login" ? tx("Sign in") : tx("Create account")}</button>
          </form>
          <div className="auth-alt">
            <span className="muted">{tx("or continue with")}</span>
            <div className="auth-providers">
              <button className="secondary" disabled title={tx("Coming soon")}>{tx("Google")} <Soon /></button>
              <button className="secondary" disabled title={tx("Coming soon")}>{tx("Microsoft")} <Soon /></button>
            </div>
          </div>
          <p className="auth-switch">
            <button className="link" disabled={busy} onClick={() => { clear(); setValidation(""); setShowPassword(false); setMode(mode === "login" ? "register" : "login"); }}>
              {mode === "login" ? tx("Don't have an account? Create an account") : tx("Have an account? Sign in")}
            </button>
          </p>
        </div>
      </section>
    </div>
  );
}
