import type { Business } from "@aou/shared";
import type { BizData, Page } from "../../shared/model/workspace";
import { Icon, Loading } from "../../shared/ui";
import { Locked } from "../../shared/ui/Locked";
import { useI18n } from "../../shared/i18n";
import { useWorkspaceCreation } from "./use-workspace-creation";

export function Creating({ business, d, refresh, go }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { tx } = useI18n();
  const { phase, error, retry, saved } = useWorkspaceCreation(business.id, d.loaded && !!d.profile, !!d.strategy, refresh, () => go("plan"));
  if (!d.loaded) return <Loading />;
  if (!d.profile) return <Locked d={d} need="profile" title="Your experience" go={go} />;
  const preparing = phase === "preparing";
  return <section className={`workspace-creation ${phase}`} aria-label={tx("Creating your experience")}>
    <div className="workspace-creation-art" aria-hidden="true">
      <div className="creation-orbit orbit-one" /><div className="creation-orbit orbit-two" />
      <div className="creation-core">m<span>.</span></div>
      <div className="creation-note note-a"><Icon name="user" size={17} /><span>{tx("Your audience")}</span></div>
      <div className="creation-note note-b"><Icon name="check" size={17} /><span>{tx("Your goals")}</span></div>
      <div className="creation-note note-c"><Icon name="chat" size={17} /><span>{tx("Your brand voice")}</span></div>
      <p>{business.name}</p>
    </div>
    <div className="workspace-creation-copy">
      <span className="eyebrow">{tx("Built around your business")}</span>
      <h2>{tx("Creating your experience")}</h2>
      <p className="lead">{tx("Your answers become a plan with direction.")}</p>
      <div className="creation-live-status" role="status" aria-live="polite" aria-atomic="true">
        {!error && <span className="interview-spinner" aria-hidden="true" />}
        <div><h3>{error ? tx("We could not finish setting up") : preparing ? tx("Your strategy is ready") : tx("Building your marketing strategy")}</h3>
          <p>{error ? tx("Your business profile is safe. You can retry from here.") : preparing ? tx("Your strategy has been saved. We are preparing your workspace view.") : tx("The AI is using your saved audience, goals and brand voice to create your strategy.")}</p>
        </div>
      </div>
      <ol className="creation-checklist" aria-label={tx("Workspace setup")}>
        <li className="done"><span><Icon name="check" size={13} /></span>{tx("Business profile saved")}</li>
        <li className={saved ? "done" : "active"}><span>{saved ? <Icon name="check" size={13} /> : "02"}</span>{saved ? tx("Marketing strategy saved") : tx("Building your marketing strategy")}</li>
        <li className={preparing ? "active" : ""}><span>03</span>{tx("Preparing your workspace")}</li>
      </ol>
      <dl className="creation-context"><div><dt>{tx("Audience")}</dt><dd dir="auto">{d.profile.audience}</dd></div><div><dt>{tx("Goals")}</dt><dd dir="auto">{d.profile.goals.join(" / ")}</dd></div></dl>
      {error && <><p role="alert" className="error">{error}</p><div className="actions"><button onClick={retry}>{tx("Try again")}</button><button className="secondary" onClick={() => go("plan")}>{tx("Continue anyway")}</button></div></>}
      {!error && <p className="muted small">{tx("This page will open your plan automatically when setup is complete.")}</p>}
    </div>
  </section>;
}
