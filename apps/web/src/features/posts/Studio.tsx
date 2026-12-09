import { useEffect, useState } from "react";
import type { Business, CalendarEntry, Post } from "@aou/shared";
import { postsApi, type Observation } from "./posts.api";
import { useI18n } from "../../shared/i18n";
import { WORKING, type BizData, type Page } from "../../shared/model/workspace";
import { Locked } from "../../shared/ui/Locked";
import { useAction } from "../../shared/hooks/useAction";
import { Empty, Icon, Loading } from "../../shared/ui";
import { PostStatus } from "../../shared/ui/PostStatus";
import { PostChat } from "./PostChat";
import { GenerationWorkspace } from "./generation/GenerationWorkspace";

export function Studio({ business, d, refresh, go, selectedPostId, onOpenPost }: { business: Business; d: BizData; refresh: () => Promise<void>; go: (page: Page) => void; selectedPostId: string | null; onOpenPost: (id: string | null) => void }) {
  const { tx } = useI18n();
  const [filter, setFilter] = useState("all");
  const { busy, error, run } = useAction();
  const [seen, setSeen] = useState<Observation | null>(null);
  const approved = d.strategy?.status === "approved";
  useEffect(() => {
    if (!approved) return;
    let off = false;
    void Promise.resolve()
      .then(() => postsApi.observation(business.id))
      .then((next) => { if (!off) setSeen(next); })
      .catch(() => undefined);
    return () => { off = true; };
  }, [business.id, approved, d.calendar.length, d.posts.length]);
  if (!d.loaded) return <Loading />;
  if (selectedPostId) return <GenerationWorkspace key={`${business.id}:${selectedPostId}`} postId={selectedPostId} business={business} onClose={() => onOpenPost(null)} refresh={refresh} />;
  if (d.strategy?.status !== "approved") return <Locked d={d} need="strategy" title={tx("Content Studio")} go={go} />;
  const created = async (post: Post) => { onOpenPost(post.id); await refresh(); };
  const planNext = async () => {
    const made = await run(() => postsApi.observedPost(business.id));
    if (!made) return;
    setSeen(made.observation);
    await created(made.post);
  };
  const fromIdea = async (entry: CalendarEntry) => { const post = await run(() => postsApi.requestPost(business.id, `${entry.topic} (${entry.pillar})`, { channel: entry.channel, entryId: entry.id })); if (post) await created(post); };
  const posts = [...d.posts].reverse().filter(post => filter === "all" || filter === "active" && WORKING.has(post.status) || filter === post.status);
  return <>
    <div className="page-title row"><div><span className="eyebrow overline">Sanad / {tx("Create with context")}</span><h2>{tx("Content Studio")}</h2><p className="muted">{tx("A brief becomes a considered draft. Watch every saved step along the way.")}</p></div><span className="studio-method">{tx("One brief. Three review rounds. Your final say.")}</span></div>
    <section className="card observe-card">
      <div className="card-head">
        <div><span className="eyebrow overline">{tx("The AI's next move")}</span><h3>{tx("Planned from what you recorded")}</h3></div>
        <span className={business.autoPublish ? "badge ok" : "badge warn"}>{business.autoPublish ? tx("Publishes on its own") : tx("Waits for your approval")}</span>
      </div>
      {seen ? (
        <>
          <p className="muted" dir="auto">{seen.summary}</p>
          <p className="muted small">{seen.judged ? tx("{n} posts judged after 24 hours", { n: seen.judged }) : tx("No post has had its 24-hour check yet.")}</p>
        </>
      ) : <p className="muted small">{tx("Reading your calendar and recorded results...")}</p>}
      <div className="actions"><button onClick={planNext} disabled={busy}>{tx(busy ? "Planning..." : "Plan the next post")}</button></div>
    </section>
    <div className="studio-request-grid"><section className="card request-surface"><PostChat business={business} channels={d.strategy.strategy.channels} scheduledTimes={d.posts.map(post => post.publishAt).filter((value): value is string => !!value)} onCreated={created} /></section><aside className="brief-context"><section className="context-summary"><span className="eyebrow">{tx("Already in the brief")}</span><h3 dir="auto">{business.name}</h3><p dir="auto">{d.strategy.strategy.positioning}</p><dl><div><dt>{tx("Target audience")}</dt><dd dir="auto">{d.profile?.audience}</dd></div><div><dt>{tx("Tone")}</dt><dd dir="auto">{d.profile?.tone.join(" · ")}</dd></div></dl><p className="muted small">{tx("Your business profile and approved strategy are included automatically.")}</p></section>
      <section className="calendar-ideas"><div className="card-head"><h3>{tx("From your calendar")}</h3><Icon name="cal" size={16} /></div>{d.calendar.filter(entry => !entry.usedByPostId).length ? d.calendar.filter(entry => !entry.usedByPostId).slice(0, 5).map(entry => <article key={entry.id} className="calendar-idea"><span className="eyebrow">{entry.date} · {tx(entry.channel)}</span><h4 dir="auto">{entry.topic}</h4><p className="muted small" dir="auto">{entry.pillar}</p><button className="link" disabled={busy} onClick={() => void fromIdea(entry)} aria-label={tx("Draft post: {v0}", { v0: entry.topic })}>{tx("Use this idea")}<Icon name="arrow" size={13} /></button></article>) : <p className="muted">{tx("Generate your calendar to fill this.")}</p>}</section></aside></div>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="card"><div className="card-head"><div><span className="eyebrow">{tx("The working collection")}</span><h3>{tx("Your content requests")}</h3></div><select className="compact-select" aria-label={tx("Filter content")} value={filter} onChange={event => setFilter(event.target.value)}><option value="all">{tx("All content")}</option><option value="active">{tx("Active generations")}</option><option value="draft_ready">{tx("Ready for review")}</option><option value="failed">{tx("Failed")}</option></select></div>{posts.length ? <div className="table-wrap"><table className="records-table"><thead><tr><th>{tx("Content request")}</th><th>{tx("Platform")}</th><th>{tx("Status")}</th><th>{tx("Open")}</th></tr></thead><tbody>{posts.map(post => <tr key={post.id}><td><button className="link" onClick={() => onOpenPost(post.id)}>{post.request}</button>{post.content && <small className="record-subtitle" dir="auto">{post.content.headline}</small>}</td><td>{post.channel ? tx(post.channel) : "—"}</td><td><PostStatus status={post.status} />{post.missedAt && <small className="record-subtitle">{tx("Missed its scheduled time")}</small>}</td><td><button className="secondary" onClick={() => onOpenPost(post.id)}>{WORKING.has(post.status) ? tx("Watch generation") : tx("Inspect")}</button></td></tr>)}</tbody></table></div> : <Empty icon="pen" title={tx("No content to show")}><p>{tx("Start with a brief. No caption writing required.")}</p></Empty>}</section>
  </>;
}
