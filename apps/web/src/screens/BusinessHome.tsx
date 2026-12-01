import { useCallback, useEffect, useState } from "react";
import type { Business } from "@aou/shared";
import { api } from "../api";
import { CalendarStep } from "./CalendarStep";
import { InterviewStep } from "./InterviewStep";
import { PostsStep } from "./PostsStep";
import { StrategyStep } from "./StrategyStep";

type Tab = "brand" | "strategy" | "calendar" | "posts";
export interface Progress { profile: boolean; strategyApproved: boolean; calendarApproved: boolean }

export function BusinessHome({ business, onBack }: { business: Business; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>("brand");
  const [progress, setProgress] = useState<Progress | null>(null);

  const refresh = useCallback(async () => {
    const [profile, strategy, calendar] = await Promise.all([
      api.profile(business.id).then(() => true, () => false),
      api.strategy(business.id).then((s) => s.status === "approved", () => false),
      api.calendar(business.id).then((c) => c.length > 0 && c.every((e) => e.status === "approved"), () => false),
    ]);
    setProgress({ profile, strategyApproved: strategy, calendarApproved: calendar });
    return { profile, strategy, calendar };
  }, [business.id]);

  useEffect(() => {
    void refresh().then((p) => setTab(!p.profile ? "brand" : !p.strategy ? "strategy" : !p.calendar ? "calendar" : "posts"));
  }, [refresh]);

  const tabs: [Tab, string, boolean][] = [
    ["brand", "1. Brand", !!progress?.profile],
    ["strategy", "2. Strategy", !!progress?.strategyApproved],
    ["calendar", "3. Calendar", !!progress?.calendarApproved],
    ["posts", "4. Posts", false],
  ];

  return (
    <>
      <button className="link" onClick={onBack}>&larr; All businesses</button>
      <h2>{business.name} <span className="muted">{business.industry}</span></h2>
      <nav className="tabs">
        {tabs.map(([k, label, done]) => (
          <button key={k} className={tab === k ? "tab active" : "tab"} onClick={() => setTab(k)}>{label}{done ? " \u2713" : ""}</button>
        ))}
      </nav>
      {!progress ? <p className="muted">Loading...</p> : (
        <>
          {tab === "brand" && <InterviewStep business={business} hasProfile={progress.profile} onChanged={refresh} onContinue={() => setTab("strategy")} />}
          {tab === "strategy" && <StrategyStep business={business} hasProfile={progress.profile} onChanged={refresh} onContinue={() => setTab("calendar")} />}
          {tab === "calendar" && <CalendarStep business={business} strategyApproved={progress.strategyApproved} onChanged={refresh} onContinue={() => setTab("posts")} />}
          {tab === "posts" && <PostsStep business={business} strategyApproved={progress.strategyApproved} />}
        </>
      )}
    </>
  );
}
