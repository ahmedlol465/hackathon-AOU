import { useI18n } from "../../shared/i18n";
import { useState } from "react";
import type { Business as BusinessType } from "@aou/shared";
import type { BizData, Page } from "../../shared/model/workspace";
import { Icon, Loading } from "../../shared/ui";
import { GraphView } from "./GraphView";
import { InterviewStep } from "./InterviewStep";

export function Business({ business, d, refresh, go }: { business: BusinessType; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const { tx } = useI18n();
  const [answered, setAnswered] = useState(0);
  if (!d.loaded) return <Loading />;
  const hasProfile = !!d.profile;

  // The 6-question interview covers "Brand Details" (first half) and "Goals" (second half).
  const steps = [
    { label: tx("Business Info"), state: "done" },
    { label: tx("Brand Details"), state: hasProfile || answered >= 3 ? "done" : "active" },
    { label: tx("Goals"), state: hasProfile ? "done" : answered >= 3 ? "active" : "todo" },
    { label: tx("Review"), state: hasProfile ? "done" : "todo" },
  ];

  return (
    <>
      <div className="page-title">
        <span className="eyebrow overline">01 / {tx("Your foundation")}</span>
        <h2>{tx("Business Onboarding")}</h2>
        <p className="muted">{tx("Tell the AI about")} {business.name}{tx("once. It builds the strategy, calendar and posts from your answers.")}</p>
      </div>
      <ol className="onboard-steps" aria-label={tx("Onboarding steps")}>
        {steps.map((s, i) => (
          <li key={s.label} className={s.state}>
            <span className="num">{s.state === "done" ? <Icon name="check" size={12} /> : i + 1}</span>
            <span className="step-label">{s.label}</span>
            {i < steps.length - 1 && <i className="line" aria-hidden="true" />}
          </li>
        ))}
      </ol>
      <div className="onboard-grid">
        <div className="onboard-art">
          <span className="eyebrow">{tx("Guided discovery")}</span>
          <h2>{tx("A brand worth understanding.")}</h2>
          <p>{tx("The AI interviews you, then builds your brand profile.")}</p>
          <p className="small">{tx("Your answers become the context for every strategy, idea and audience review.")}</p>
        </div>
        <InterviewStep business={business} hasProfile={hasProfile} onChanged={refresh} onContinue={() => go("creating")} onProgress={setAnswered} />
      </div>
      {hasProfile && <GraphView businessId={business.id} version={d.profile} />}
    </>
  );
}
