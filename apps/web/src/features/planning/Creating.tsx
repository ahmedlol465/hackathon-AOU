import { planningApi } from "./planning.api";
import { useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";

import type { BizData, Page } from "../../shared/model/workspace";
import { Icon, Loading } from "../../shared/ui";
import { Locked } from "../../shared/ui/Locked";
import { t } from "../../shared/i18n";

const STEPS = ["Reading your brand profile", "Building your marketing strategy", "Preparing your experience"];
/**
 * The shortest time the "creating" screen stays up once the work starts.
 *
 * The strategy usually comes back in a few seconds, which made the screen flash past. A
 * short floor holds it long enough to be read, and never adds a second after the model
 * has answered - a slow model simply runs past it. Long enough to see, short enough that
 * nobody waits on the animation.
 */
export const SHOWCASE_MS = 2_500;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** "Creating your experience": generates the strategy after the interview, then lands on the plan page. */
export function Creating({ business, d, refresh, go, showcaseMs = SHOWCASE_MS }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void; showcaseMs?: number }) {
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!d.loaded || !d.profile) return;
    if (d.strategy) { go("plan"); return; }
    let off = false;
    startedAt.current = Date.now();
    // The bar moves on its own while the model works, and stops short of full until it answers.
    const tick = setInterval(() => {
      const share = showcaseMs > 0 ? Math.min(1, (Date.now() - startedAt.current) / showcaseMs) : 1;
      setProgress(Math.min(94, Math.round(share * 94)));
    }, 120);
    void (async () => {
      setError(null);
      setStep(0);
      setProgress(2);
      await wait(500);
      try {
        if (off) return;
        setStep(1);
        await planningApi.makeStrategy(business.id);
        if (off) return;
        setStep(2);
        await wait(Math.max(0, showcaseMs - (Date.now() - startedAt.current)));
        if (off) return;
        setProgress(100);
        await refresh();
        await wait(400);
        if (!off) go("plan");
      } catch (e) {
        if (!off) setError(e instanceof Error ? e.message : t("Something went wrong"));
      } finally {
        clearInterval(tick);
      }
    })();
    return () => { off = true; clearInterval(tick); };
  }, [d.loaded, d.profile, d.strategy, business.id, refresh, go, nonce, showcaseMs]);

  if (!d.loaded) return <Loading />;
  if (!d.profile) return <Locked d={d} need="profile" title="Your experience" go={go} />;

  return (
    <div className="creating-wrap">
      <div className="card creating-card">
        <span className="creating-art" aria-hidden="true"><Icon name="bot" size={54} /></span>
        <h2>{t("Creating your experience")}</h2>
        <p className="muted">{t("The AI is turning what it learned about {name} into your marketing plan.", { name: business.name })}</p>
        <div className="creating-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={t("Progress")}>
          <i style={{ width: `${progress}%` }} />
        </div>
        <ol className="creating-steps">
          {STEPS.map((label, i) => (
            <li key={label} className={i < step ? "done" : i === step && !error ? "active" : ""}>
              <span className="num">{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
              <span>{t(label)}{i === step && !error ? "..." : ""}</span>
            </li>
          ))}
        </ol>
        {!error && <p className="muted small">{t("Keep this page open for a moment. Your strategy is being written now.")}</p>}
        {error && (
          <>
            <p role="alert" className="error">{error}</p>
            <div className="actions center">
              <button onClick={() => setNonce((n) => n + 1)}>{t("Try again")}</button>
              <button className="link" onClick={() => go("plan")}>{t("Continue anyway")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
