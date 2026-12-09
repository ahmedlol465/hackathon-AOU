import { useState } from "react";
import type { Business as BusinessType } from "@aou/shared";
import type { BizData, Page } from "../../shared/model/workspace";
import { Icon, Loading } from "../../shared/ui";
import { GraphView } from "./GraphView";
import { InterviewStep } from "./InterviewStep";
import { t } from "../../shared/i18n";

const interviewLanguage = (business: BusinessType): "ar" | "en" => business.intake?.language ?? (/\p{Script=Arabic}/u.test(`${business.description ?? ""} ${business.name}`) ? "ar" : "en");

export function Business({ business, d, refresh, go }: { business: BusinessType; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void }) {
  const [answered, setAnswered] = useState(0);
  if (!d.loaded) return <Loading />;
  const hasProfile = !!d.profile;
  const language = interviewLanguage(business);
  const personaName = language === "ar" ? "سند" : "Sanad";
  const caption = language === "ar" ? "سند يسألك، وبعدها يبني بروفايل البراند بتاعك." : "Sanad interviews you, then builds your brand profile.";

  // The 6-question interview covers "Brand Details" (first half) and "Goals" (second half).
  const steps = [
    { label: "Business Info", state: "done" },
    { label: "Brand Details", state: hasProfile || answered >= 3 ? "done" : "active" },
    { label: "Goals", state: hasProfile ? "done" : answered >= 3 ? "active" : "todo" },
    { label: "Review", state: hasProfile ? "done" : "todo" },
  ];

  return (
    <>
      <div className="page-title">
        <h2>{t("Business Onboarding")}</h2>
        <p className="muted">{t("Tell the AI about {name} once. It builds the strategy, calendar and posts from your answers.", { name: business.name })}</p>
      </div>
      <ol className="onboard-steps" aria-label={t("Onboarding steps")}>
        {steps.map((s, i) => (
          <li key={s.label} className={s.state}>
            <span className="num">{s.state === "done" ? <Icon name="check" size={12} /> : i + 1}</span>
            <span className="step-label">{t(s.label)}</span>
            {i < steps.length - 1 && <i className="line" aria-hidden="true" />}
          </li>
        ))}
      </ol>
      <div className="onboard-grid">
        <div className="onboard-art">
          <span className="interview-persona" dir={language === "ar" ? "rtl" : "ltr"}>
            <img src="/sanad-avatar.svg" alt="" role="img" aria-label={personaName} width={62} height={62} />
            <strong dir="auto">{personaName}</strong>
          </span>
          <p dir="auto">{caption}</p>
        </div>
        <InterviewStep business={business} hasProfile={hasProfile} onChanged={refresh} onContinue={() => go("creating")} onProgress={setAnswered} />
      </div>
      {hasProfile && <GraphView businessId={business.id} version={d.profile} />}
    </>
  );
}
