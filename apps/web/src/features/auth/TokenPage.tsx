import { useEffect, useState, type FormEvent } from "react";
import { setToken, setUser } from "../../shared/auth/session";
import { useAction } from "../../shared/hooks/useAction";
import { Icon } from "../../shared/ui";
import { authApi } from "./auth.api";
import { t } from "../../shared/i18n";

/** The two links the API mails out: choosing a new password, and confirming an address. */
export type TokenKind = "reset" | "verify";

const token = () => new URLSearchParams(window.location.search).get("token") ?? "";

/** Leaves the token out of the address bar once it has been used. */
const backToSignIn = () => window.location.assign("/");

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="brandmark"><span className="logo"><Icon name="logo" size={15} /></span><span>Sanad<span className="brand-tag">{t("Manage your social media")}</span></span></div>
        <div className="auth-hero-mid"><h1>{t("Your AI-Powered Marketing Team")}</h1><p className="auth-tag">{t("Plan. Create. Grow.")}</p></div>
        <div className="auth-bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      </section>
      <section className="auth-panel">
        <div className="auth card">
          <h2>{t(title)}</h2>
          {children}
        </div>
      </section>
    </div>
  );
}

export function TokenPage({ kind }: { kind: TokenKind }) {
  const { busy, error, run } = useAction();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [mismatch, setMismatch] = useState(false);

  // A verification link is one click, so it fires as soon as the page opens.
  useEffect(() => {
    if (kind !== "verify") return;
    void run(async () => { await authApi.verifyEmail(token()); setDone(true); });
  }, [kind, run]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setMismatch(true);
    setMismatch(false);
    const ok = await run(async () => { await authApi.resetPassword(token(), password); setDone(true); });
    if (ok) { setToken(""); setUser(null); }
  };

  if (!token()) {
    return (
      <Frame title="This link is incomplete">
        <p className="muted">{t("The link is missing its code. Open the newest message we sent, or ask for a new link.")}</p>
        <button className="block" onClick={backToSignIn}>{t("Back to sign in")}</button>
      </Frame>
    );
  }

  if (kind === "verify") {
    return (
      <Frame title={done ? "Email confirmed" : "Confirming your email"}>
        {error && <p role="alert" className="error">{error}</p>}
        {done
          ? <><p className="muted">{t("Thanks. Your address is confirmed and you can use the whole app.")}</p><button className="block" onClick={backToSignIn}>{t("Go to sign in")}</button></>
          : !error && <p className="muted">{t("One moment...")}</p>}
        {error && <button className="block" onClick={backToSignIn}>Back to sign in</button>}
      </Frame>
    );
  }

  return (
    <Frame title={done ? "Password changed" : "Choose a new password"}>
      {done ? (
        <><p className="muted">{t("Done. Sign in with your new password.")}</p><button className="block" onClick={backToSignIn}>{t("Go to sign in")}</button></>
      ) : (
        <form onSubmit={submit}>
          <p className="muted">{t("Pick something you have not used here before. Eight characters or more.")}</p>
          <label>{t("New password")}<input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus /></label>
          <label>{t("Repeat it")}<input type="password" minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></label>
          {mismatch && <p role="alert" className="error">{t("The two passwords do not match.")}</p>}
          {error && <p role="alert" className="error">{error}</p>}
          <button className="block" disabled={busy}>{t(busy ? "Saving..." : "Save password")}</button>
        </form>
      )}
    </Frame>
  );
}
