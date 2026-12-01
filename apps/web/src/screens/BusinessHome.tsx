import { useCallback, useEffect } from "react";
import type { Business } from "@aou/shared";
import { api } from "../api";
import { CalendarStep } from "./CalendarStep";
import { InterviewStep } from "./InterviewStep";
import { PostsStep } from "./PostsStep";
import { StrategyStep } from "./StrategyStep";
import { Settings } from "./Settings";
import { Icon, Loading } from "../ui";

export type Tab = "brand" | "strategy" | "calendar" | "posts" | "settings";
export interface Progress { profile: boolean; strategyApproved: boolean; calendarApproved: boolean }

export function BusinessHome({ business, tab, setTab, progress, setProgress, onSignOut }: { business: Business; tab: Tab; setTab: (t: Tab) => void; progress: Progress | null; setProgress: (p: Progress) => void; onSignOut: () => void }) {

  const refresh = useCallback(async () => {
    const [profile, strategy, calendar] = await Promise.all([
      api.profile(business.id).then(() => true, () => false),
      api.strategy(business.id).then((s) => s.status === "approved", () => false),
      api.calendar(business.id).then((c) => c.length > 0 && c.every((e) => e.status === "approved"), () => false),
    ]);
    setProgress({ profile, strategyApproved: strategy, calendarApproved: calendar });
    return { profile, strategy, calendar };
  }, [business.id, setProgress]);

  useEffect(() => {
    void refresh().then((p) => setTab(!p.profile ? "brand" : !p.strategy ? "strategy" : !p.calendar ? "calendar" : "posts"));
  }, [refresh]);

  const tabs: [Tab, string, string, boolean][] = [
    ["brand", "Brand", "AI interview", !!progress?.profile],
    ["strategy", "Strategy", "Review and approve", !!progress?.strategyApproved],
    ["calendar", "Calendar", "Plan the weeks", !!progress?.calendarApproved],
    ["posts", "Posts", "Draft and publish", false],
  ];

  return (
    <>
      <div className="biz-head">
        <span className="avatar">{business.name.slice(0, 1).toUpperCase()}</span>
        <div><h2>{business.name}</h2><span className="muted">{business.industry}</span></div>
      </div>
      <div className="workspace">
      <ol className="stepper" aria-label="Setup steps">
        {tabs.map(([k, label, sub, done], i) => (
          <li key={k} style={{ display: "contents" }}>
            <button className={`step${tab === k ? " active" : ""}${done ? " done" : ""}`} aria-current={tab === k ? "step" : undefined} onClick={() => setTab(k)}>
              <span className="num">{done ? <Icon name="check" size={15} /> : i + 1}</span>
              <span className="txt">{label}<small>{done ? "Done" : sub}</small></span>
            </button>
          </li>
        ))}
      </ol>
      <div>
      {progress && (() => {
        const msg = !progress.profile ? ["brand", "Next: answer a few questions about your brand"] : !progress.strategyApproved ? ["strategy", "Next: review and approve your strategy"] : !progress.calendarApproved ? ["calendar", "Next: generate and approve your calendar"] : ["posts", "Ready: draft posts from your calendar"];
        return tab !== msg[0] ? (
          <div className="nextup"><span>{msg[1]}</span><button onClick={() => setTab(msg[0] as Tab)}>Go there <Icon name="arrow" size={16} /></button></div>
        ) : null;
      })()}
      {!progress ? <Loading /> : (
        <>
          {tab === "brand" && <InterviewStep business={business} hasProfile={progress.profile} onChanged={refresh} onContinue={() => setTab("strategy")} />}
          {tab === "strategy" && <StrategyStep business={business} hasProfile={progress.profile} onChanged={refresh} onContinue={() => setTab("calendar")} />}
          {tab === "calendar" && <CalendarStep business={business} strategyApproved={progress.strategyApproved} onChanged={refresh} onContinue={() => setTab("posts")} />}
          {tab === "posts" && <PostsStep business={business} strategyApproved={progress.strategyApproved} />}
          {tab === "settings" && <Settings business={business} onRedo={() => setTab("brand")} onSignOut={onSignOut} />}
        </>
      )}
      </div>
      </div>
    </>
  );
}
