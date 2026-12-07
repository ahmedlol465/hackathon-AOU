import { postsApi } from "./posts.api";
import { useEffect, useState } from "react";
import type { Business, CalendarEntry } from "@aou/shared";

import { WORKING, type BizData, type Page } from "../../shared/model/workspace";
import { Locked } from "../../shared/ui/Locked";
import { useAction } from "../../shared/hooks/useAction";
import { Empty, Icon, Loading } from "../../shared/ui";
import { PostCard } from "./PostCard";
import { PostChat } from "./PostChat";
import { Review } from "./Review";
import { t } from "../../shared/i18n";

const STEPS = ["Request", "Market", "Culture", "Create", "Personas"];
const PROGRESS_LINES = ["Understanding your request", "Analyzing sources and market", "Checking local culture", "Writing and combining", "Reviewing audience feedback and cultural fit"];
const STAGE: Record<string, number> = { queued: 1, researching: 2, writing: 3, reviewing: 4, draft_ready: 5, approved: 5, published: 5, rejected: 5, failed: 1 };

export function Studio({ business, d, refresh, go, openPostId, onOpenPost }: {
  business: Business; d: BizData; refresh: () => Promise<void>; go: (p: Page) => void;
  /** The post named in the address, so a shared link opens straight into it. */
  openPostId?: string | null; onOpenPost?: (postId: string | null) => void;
}) {
  const [reviewId, setReviewId] = useState<string | null>(openPostId ?? null);
  const { busy, error, run } = useAction();

  useEffect(() => { setReviewId(openPostId ?? null); }, [openPostId]);
  const open = (postId: string | null) => { setReviewId(postId); onOpenPost?.(postId); };

  if (!d.loaded) return <Loading />;
  if (d.strategy?.status !== "approved") return <Locked d={d} need="strategy" title="Content Studio" go={go} />;

  const channels = d.strategy.strategy.channels;
  const ideas = d.calendar.slice(0, 4);
  const posts = d.posts;
  const latest = posts[posts.length - 1] ?? null;
  const stage = latest ? STAGE[latest.status] ?? 0 : 0;
  const working = !latest || WORKING.has(latest.status) || latest.status === "failed";
  const reviewPost = posts.find((p) => p.id === reviewId) ?? null;
  if (reviewPost) return <Review post={reviewPost} onBack={() => open(null)} onChange={refresh} />;

  const fromIdea = async (e: CalendarEntry) => {
    if (await run(() => postsApi.requestPost(business.id, `${e.topic} (${e.pillar})`, { channel: e.channel }))) await refresh();
  };

  return (
    <>
      <div className="page-title">
        <h2>{t("AI Content Studio")}</h2>
        <p className="muted">{t("Create content with your multi-agent AI team.")}</p>
      </div>
      <ol className="pipe" aria-label={t("Creation stages")}>
        {STEPS.map((s, i) => {
          const state = i < stage ? "done" : i === stage && working ? "active" : i === 0 && !latest ? "active" : "todo";
          return (
            <li key={s} className={state}>
              <span className="num">{state === "done" ? <Icon name="check" size={12} /> : i + 1}</span>
              <span className="step-label">{t(s)}</span>
              {i < STEPS.length - 1 && <i className="line" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      <div className="studio-grid">
        <div>
          {ideas.length > 0 && (
            <div className="card ideas">
              <div className="card-head"><h3><Icon name="cal" /> {t("From your calendar")}</h3><span className="muted">{t("One click drafts the post")}</span></div>
              <ul className="idea-list">
                {ideas.map((e) => (
                  <li key={e.id}>
                    <span className="idea-date">{e.date}</span>
                    <span className="idea-topic">{e.topic}<small className="muted"> {e.channel}</small></span>
                    <button className="secondary" onClick={() => fromIdea(e)} disabled={busy} aria-label={`${t("Draft post:")} ${e.topic}`}>{t("Draft")}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <PostChat business={business} channels={channels} onCreated={refresh} />
          {error && <p role="alert" className="error">{error}</p>}
          {posts.length === 0 ? <Empty icon="pen" title={t("No posts yet")}>{t("Describe what you want above and the AI will research and write a draft.")}</Empty> : [...posts].reverse().map((p) => <PostCard key={p.id} post={p} onChange={() => void refresh()} onReview={() => open(p.id)} />)}
        </div>
        <aside className="card live">
          <div className="card-head"><h3><Icon name="bot" /> {t("Live progress")}</h3></div>
          {!latest ? (
            <p className="muted">{t("Send a request and the agents get to work. Their progress shows here.")}</p>
          ) : (
            <ul className="live-list">
              {PROGRESS_LINES.map((line, i) => {
                const state = i < stage ? "done" : i === stage && WORKING.has(latest.status) ? "run" : i === stage && latest.status === "failed" ? "fail" : "todo";
                return (
                  <li key={line} className={state}>
                    <span className="live-ico">
                      {state === "done" ? <Icon name="check" size={11} /> : state === "run" ? <span className="spinner small" /> : state === "fail" ? "!" : <span className="circle" />}
                    </span>
                    {t(line)}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="live-note"><Icon name="wand" size={14} /><span>{t("The agents research, write and review in three rounds. Progress updates automatically.")}</span></div>
        </aside>
      </div>
    </>
  );
}
