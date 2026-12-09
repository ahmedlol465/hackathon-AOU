import { useI18n } from "../../shared/i18n";
import { authApi } from "./auth.api";
import { useId, useState, type FormEvent } from "react";
import { setToken, setUser } from "../../shared/auth/session";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { Brand, BrandComposition } from "../../shared/ui/Brand";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { loginInput, registerInput } from "@aou/shared";

/** Where the landing page sends people: /signin opens the form in sign-in mode, /signup in registration mode. */
export type AuthMode = "login" | "register";

/** Keeps the address in step with the form while the visitor is on /signin or /signup. */
function setAuthPath(mode: AuthMode): void {
  const path = window.location.pathname.replace(/\/+$/, "");
  if (path !== "" && path !== "/signin" && path !== "/signup") return;
  const next = mode === "login" ? "/signin" : "/signup";
  if (path !== next) window.history.replaceState({}, "", next);
}

export function Auth({ onDone, initialMode = "login" }: { onDone: () => void; initialMode?: AuthMode }) {
  const { tx } = useI18n();
  const [mode, setMode] = useState<"login" | "register" | "forgot">(initialMode);
  const [requested, setRequested] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [validation, setValidation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const passwordId = useId();
  const { busy, error, run, clear } = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === "forgot") {
      if (!loginInput.shape.email.safeParse(email).success) { setValidation(tx("Enter a valid email and complete the required fields.")); return; }
      setValidation("");
      const asked = await run(() => authApi.forgotPassword(email.trim()));
      if (asked) setRequested(true);
      return;
    }
    const parsed = (mode === "login" ? loginInput : registerInput).safeParse({ email, password, name });
    if (!parsed.success) { setValidation(mode === "register" && password.length < 8 ? tx("Use a password with at least 8 characters.") : tx("Enter a valid email and complete the required fields.")); return; }
    setValidation("");
    const r = await run(() => (mode === "login" ? authApi.login(email.trim(), password) : authApi.register(email.trim(), password, name.trim())));
    if (r) { setToken(r.token); setUser(r.user); onDone(); }
  };

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <a className="brand-home" href="/" aria-label={tx("Sanad home")}><Brand /></a>
        <div className="auth-hero-mid">
          <span className="eyebrow">{tx("Creative Intelligence Studio")}</span>
          <h1>{tx("Good content starts with understanding.")}</h1>
          <p className="auth-tag">{tx("Turn your business context into considered content. Research, refine, then make it yours.")}</p>
          <BrandComposition />
        </div>
        <small>{tx("Your business. Your voice. Your final say.")}</small>
      </section>
      <section className="auth-panel">
        <LanguageSwitcher />
        <div className="auth card">
          <h2>{mode === "forgot" ? tx("Reset your password") : mode === "login" ? tx("Welcome Back") : tx("Create your account")}</h2>
          <p className="muted">{mode === "forgot" ? tx("We will send a link to choose a new one.") : mode === "login" ? tx("Sign in to your account") : tx("Tell the AI about your business once. It does the rest.")}</p>
          <form onSubmit={submit} noValidate>
            {mode === "register" && (<label>{tx("Your name")}<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} /></label>)}
            <label>{tx("Email")}<input type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} /></label>
            {mode !== "forgot" && <><label htmlFor={passwordId}>{tx("Password")}</label>
            <div className="password-field">
              <input id={passwordId} type={showPassword ? "text" : "password"} dir="ltr" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : 1} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" className="secondary password-toggle" aria-label={showPassword ? tx("Hide password") : tx("Show password")} title={showPassword ? tx("Hide password") : tx("Show password")} aria-controls={passwordId} aria-pressed={showPassword} onClick={() => setShowPassword((show) => !show)}><Icon name={showPassword ? "eye-off" : "eye"} size={20} /></button>
            </div></>}
            {mode === "register" && <p className="muted small">{tx("Use at least 8 characters. Choose a password you do not use elsewhere.")}</p>}
            {validation && <p role="alert" className="error">{validation}</p>}
            {error && <p role="alert" className="error">{error}</p>}
            {requested && <p role="status" className="muted">{tx("If that address has an account, a reset link is on its way. Check the inbox, then come back here.")}</p>}
            <button className="block" disabled={busy}>{busy ? tx("Please wait...") : mode === "forgot" ? tx("Send reset link") : mode === "login" ? tx("Sign in") : tx("Create account")}</button>
          </form>
          <p className="auth-note">{tx("Content shaped by context. Always reviewed by you.")}</p>
          <p className="auth-switch">
            <button className="link" disabled={busy} onClick={() => { const next = mode === "login" ? "register" : "login"; clear(); setValidation(""); setShowPassword(false); setRequested(false); setAuthPath(next); setMode(next); }}>
              {mode === "login" ? tx("Don't have an account? Create an account") : tx("Have an account? Sign in")}
            </button>
          </p>
          <p className="auth-switch">
            {mode === "forgot"
              ? <button className="link" disabled={busy} onClick={() => { clear(); setValidation(""); setRequested(false); setAuthPath("login"); setMode("login"); }}>{tx("Back to sign in")}</button>
              : <button className="link" disabled={busy} onClick={() => { clear(); setValidation(""); setRequested(false); setMode("forgot"); }}>{tx("Forgot your password?")}</button>}
          </p>
        </div>
      </section>
    </div>
  );
}
