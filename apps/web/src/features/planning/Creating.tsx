import { useI18n } from "../../shared/i18n";
import { planningApi } from "./planning.api";
import { useEffect, useState } from "react";
import type { Business } from "@aou/shared";

import type { BizData, Page } from "../../shared/model/workspace";
import { Icon, Loading } from "../../shared/ui";
import { Locked } from "../../shared/ui/Locked";
import { errorMessage } from "../../shared/api/http";

const STEPS = ["Reading your brand profile", "Building your marketing strategy", "Preparing your experience"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** "Creating your experience": generates the strategy after the interview, then lands on the plan page. */
export function Creating({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { tx } = useI18n();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!d.loaded || !d.profile) return;
    if (d.strategy) { go("plan"); return; }
    let off = false;
    void (async () => {
      setError(null);
      setStep(0);
      await wait(600);
      try {
        if (off) return;
        setStep(1);
        await planningApi.makeStrategy(business.id);
        if (off) return;
        setStep(2);
        await refresh();
        await wait(900);
        if (!off) go("plan");
      } catch (e) {
        if (!off) setError(errorMessage(e));
      }
    })();
    return () => { off = true; };
  }, [d.loaded, d.profile, d.strategy, business.id, refresh, go, nonce]);

  if (!d.loaded) return <Loading />;
  if (!d.profile) return <Locked d={d} need="profile" title={tx("Your experience")} go={go} />;

  return (
    <div className="creating-wrap">
      <div className="card creating-card">
        <span className="creating-art" aria-hidden="true"><Icon name="bot" size={54} /></span>
        <h2>{tx("Creating your experience")}</h2>
        <p className="muted">{tx("The AI is turning what it learned about")} {business.name}{tx("into your marketing plan.")}</p>
        <ol className="creating-steps">
          {STEPS.map((label, i) => (
            <li key={label} className={i < step ? "done" : i === step && !error ? "active" : ""}>
              <span className="num">{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
              <span>{tx(label)}{i === step && !error ? "..." : ""}</span>
            </li>
          ))}
        </ol>
        {error && (
          <>
            <p role="alert" className="error">{error}</p>
            <div className="actions center">
              <button onClick={() => setNonce((n) => n + 1)}>{tx("Try again")}</button>
              <button className="link" onClick={() => go("plan")}>{tx("Continue anyway")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
