import { useState } from "react";
import type { Business } from "@aou/shared";
import { dateLocale, useI18n } from "../../shared/i18n";
import { nextPage, progressOf, WORKING, type BizData, type Page } from "../../shared/model/workspace";
import { Empty, Icon, Loading } from "../../shared/ui";
import { BrandComposition } from "../../shared/ui/Brand";
import { PostStatus } from "../../shared/ui/PostStatus";

export const fmtDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "short", day: "numeric", timeZone: "UTC" });

export function Dashboard({ name, business, d, go, onOpenPost }: { name: string; business: Business; d: BizData; go: (page: Page) => void; onOpenPost?: (id: string) => void }) {
  const { tx } = useI18n();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  if (!d.loaded) return <Loading rows={4} />;
  const progress = progressOf(d);
  const ready = d.posts.filter(post => post.status === "draft_ready");
  const active = d.posts.filter(post => WORKING.has(post.status));
  const posts = [...d.posts].reverse().filter(post => post.request.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (filter === "all" || filter === "active" && WORKING.has(post.status) || filter === post.status));
  const steps = [{ label: "Brand profile", complete: !!d.profile, page: "business" }, { label: "Marketing strategy", complete: progress.strategy, page: d.strategy ? "plan" : "creating" }, { label: "Content calendar", complete: progress.calendar, page: "plan" }] as const;
  return <>
    <div className="page-title row"><div><span className="eyebrow overline">{tx("Your workspace")} / <bdi>{business.name}</bdi></span><h2>{tx("Welcome back,")} <bdi>{name.split(" ")[0]}</bdi>.</h2><p className="muted">{tx("A clear view of your next move.")}</p></div><button className="accent" onClick={() => go(nextPage(d))}><Icon name="plus" size={16} />{progress.strategy ? tx("Create content") : tx("Continue setup")}</button></div>
    <section className="workspace-hero"><div><span className="eyebrow overline">{tx("Context before content")}</span><h2>{tx("Create with insight.")}</h2><p>{tx("Bring the idea. See the research, audience feedback and revisions that shape it.")}</p><div className="actions"><button className="accent directional" onClick={() => go(nextPage(d))}>{progress.strategy ? tx("Open Content Studio") : tx("Build your foundation")}<Icon name="arrow" size={15} /></button></div></div><BrandComposition /></section>
    <div className="metric-strip">{[["Content pieces", d.posts.length], ["Active generations", active.length], ["Awaiting review", ready.length], ["Published", d.posts.filter(post => post.status === "published").length]].map(([label, value]) => <div className="metric-item" key={label}><span>{tx(String(label))}</span><strong>{value}</strong><small>{tx("In this workspace")}</small></div>)}</div>
    <div className="dashboard-columns"><section className="card"><div className="card-head"><h3>{tx("Content queue")}</h3><button className="link" onClick={() => go("studio")}>{tx("View all")} <Icon name="arrow" size={14} /></button></div>
      <div className="record-toolbar"><input aria-label={tx("Search content")} placeholder={tx("Search by content request…")} value={search} onChange={event => setSearch(event.target.value)} /><select aria-label={tx("Filter content")} value={filter} onChange={event => setFilter(event.target.value)}><option value="all">{tx("All content")}</option><option value="active">{tx("Active generations")}</option><option value="draft_ready">{tx("Ready for review")}</option><option value="approved">{tx("Approved")}</option><option value="published">{tx("Published")}</option><option value="failed">{tx("Failed")}</option></select></div>
      {posts.length ? <div className="table-wrap"><table className="records-table"><thead><tr><th>{tx("Content request")}</th><th>{tx("Platform")}</th><th>{tx("Status")}</th></tr></thead><tbody>{posts.map(post => <tr key={post.id}><td><button className="link" onClick={() => onOpenPost?.(post.id)}>{post.request}</button></td><td>{post.channel ? tx(post.channel) : "—"}</td><td><PostStatus status={post.status} /></td></tr>)}</tbody></table></div> : <Empty icon="pen" title={tx("No content to show")}><p>{tx("Your requests and their progress will appear here.")}</p></Empty>}
    </section><aside><section className="card"><div className="card-head"><h3>{tx("Your foundation")}</h3><span className="section-number">01—03</span></div>{steps.map((step, index) => <div key={step.label} className={`next-step${step.complete ? " complete" : ""}`}><span className="step-marker">{step.complete ? <Icon name="check" size={12} /> : index + 1}</span><span className="grow"><strong>{tx(step.label)}</strong><p className="muted small">{step.complete ? tx("Complete") : tx("Needs your attention")}</p></span><button className="link" onClick={() => go(step.page)} aria-label={tx("Open {section}", { section: tx(step.label) })}><Icon name="arrow" size={16} /></button></div>)}</section>
      <section className="card"><div className="card-head"><h3>{tx("Upcoming content")}</h3><button className="link" onClick={() => go("plan")}>{tx("View calendar")}</button></div>{d.calendar.length ? <ul className="up-list">{d.calendar.slice(0, 4).map(entry => <li key={entry.id}><span className="up-date">{fmtDate(entry.date)}</span><span className="grow"><strong>{entry.topic}</strong><small className="muted">{tx(entry.channel)}</small></span></li>)}</ul> : <p className="muted">{tx("Your approved strategy is the starting point for a content calendar.")}</p>}</section>
    </aside></div>
  </>;
}
