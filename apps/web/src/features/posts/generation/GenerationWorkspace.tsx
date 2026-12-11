import { useEffect, useId, useState } from "react";
import type { Business, PostImage } from "@aou/shared";
import { usePostGeneration } from "./use-post-generation";
import { latestRound } from "./model";
import { useI18n, dateLocale } from "../../../shared/i18n";
import { generationErrorMessage } from "../../../shared/api/http";
import { useAction } from "../../../shared/hooks/useAction";
import { Icon, Loading } from "../../../shared/ui";
import { Tabs } from "../../../shared/ui/Tabs";
import { PostStatus } from "../../../shared/ui/PostStatus";
import { mediaApi } from "../../media/media.api";
import { postsApi } from "../posts.api";
import { Review } from "../Review";
import { GenerationHistory } from "../GenerationHistory";
import { WorkflowTimeline } from "./WorkflowTimeline";
import { AudienceLab } from "./AudienceLab";
import { ResearchPanel } from "./ResearchPanel";
import { DraftComparison } from "./DraftComparison";
import { PostPreview } from "./PostPreview";
type Panel = "preview" | "audience" | "research" | "compare" | "history" | "final";

export function GenerationWorkspace({ postId, business, onClose, refresh }: { postId: string; business: Business; onClose: () => void; refresh: () => Promise<void> }) {
  const { tx } = useI18n();
  const tabsId = useId();
  const data = usePostGeneration(postId, business.id);
  const [follow, setFollow] = useState(true), [pinnedRun, setPinnedRun] = useState<string | null>(null), [pinnedRound, setPinnedRound] = useState(1), [selectedPanel, setSelectedPanel] = useState<Panel>("preview");
  const [images, setImages] = useState<PostImage[]>([]);
  const { busy, error, run: action } = useAction();
  const post = data.post, latest = data.runs.at(-1) ?? null;
  const run = follow ? latest : data.runs.find(item => item.id === pinnedRun) ?? latest;
  const round = follow ? latestRound(run) : pinnedRound;
  const complete = latest?.status === "completed" && !!post?.content && !["queued", "researching", "writing", "reviewing", "failed"].includes(post.status);
  const panel: Panel = follow ? complete ? "final" : run?.audience && run.drafts.length ? "audience" : "preview" : selectedPanel;
  const inspect = (next: Panel) => { setFollow(false); setPinnedRun(next === "final" ? latest?.id ?? null : run?.id ?? null); setPinnedRound(round); setSelectedPanel(next); };
  const onRound = (number: number) => { inspect("audience"); setPinnedRound(number); };
  const changed = async () => { data.reload(); await refresh(); };
  useEffect(() => { let active = true; void mediaApi.images(postId).then(items => { if (active) setImages(items); }, () => undefined); return () => { active = false; }; }, [postId, post?.status]);
  if (data.loading) return <Loading rows={5} />;
  if (!post) return <section className="card"><button className="link" onClick={onClose}>{tx("Back to studio")}</button><p className="error" role="alert">{data.error ?? tx("Post unavailable")}</p><button className="secondary" onClick={data.reload}>{tx("Retry loading")}</button></section>;
  const inputVersion = run?.rounds.find(item => item.round === round)?.draftVersion ?? round - 1;
  const preview = panel === "audience" ? run?.drafts.find(item => item.version === inputVersion) : run?.drafts.at(-1);
  const content = preview?.content ?? (complete && run?.id === latest?.id ? post.content : null);
  const items: { value: Panel; label: string; disabled?: boolean }[] = [{ value: "preview", label: tx("Draft preview") }, { value: "audience", label: tx("Audience Lab") }, { value: "research", label: tx("Research & evidence") }, { value: "compare", label: tx("Version comparison") }, { value: "history", label: tx("Generation history") }, { value: "final", label: tx("Human review"), disabled: !complete }];
  return <section className="generation-workspace" data-testid="generation-workspace">
    <div className="workspace-heading"><div><button className="link back" onClick={onClose}><Icon name="arrow" size={13} />{tx("Back to studio")}</button><span className="eyebrow overline">{tx("Live Generation Workspace")}</span><h2>{post.request}</h2><div className="workspace-status"><PostStatus status={post.status} /><span>{post.channel ? tx(post.channel) : "—"}</span>{run && <span>{tx("Attempt {number}", { number: data.runs.findIndex(item => item.id === run.id) + 1 })}</span>}<span className="connection-state">{data.error ? tx("Connection interrupted") : data.polling ? tx("Syncing saved checkpoints") : tx("All saved results loaded")}</span></div></div><div className="workspace-controls"><span className="tip-wrap" data-tip={tx("Keeps this view on the newest generation attempt and round. Turn it off to pin what you are looking at.")}><button className={follow ? "follow-button active" : "secondary"} aria-pressed={follow} aria-describedby={`${tabsId}-follow-help`} onClick={() => { setFollow(value => !value); setPinnedRun(run?.id ?? null); setPinnedRound(round); setSelectedPanel(panel); }}>{follow ? tx("Following latest") : tx("Follow latest")}</button></span><span id={`${tabsId}-follow-help`} className="sr-only">{tx("Keeps this view on the newest generation attempt and round. Turn it off to pin what you are looking at.")}</span><button className="secondary" onClick={onClose}>{tx("Keep working elsewhere")}</button></div></div>
    {data.error && <div className="connection-notice" role="status">{tx("Connection interrupted. Saved results stay visible; reconnecting safely.")} <button className="link" onClick={data.reload}>{tx("Retry loading")}</button></div>}
    {post.status === "failed" && <div className="failure-notice" role="alert"><p>{generationErrorMessage(post.error)}</p><button disabled={busy} onClick={async () => { if (await action(() => postsApi.retryPost(post.id))) { setFollow(true); await changed(); } }}>{tx("Retry saved attempt")}</button></div>}
    {complete && !follow && panel !== "final" && <div className="ready-notice" role="status"><strong>{tx("Your final draft is ready.")}</strong><span>{tx("Keep inspecting, or open the human review.")}</span><button onClick={() => { inspect("final"); setPinnedRun(latest?.id ?? null); }}>{tx("Open final review")}</button></div>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="workspace-attempt-bar"><label>{tx("Generation attempt")}<select aria-label={tx("Generation attempt")} value={run?.id ?? ""} onChange={event => { setFollow(false); setPinnedRun(event.target.value); setPinnedRound(1); setSelectedPanel("audience"); }}>{data.runs.map((item, index) => <option key={item.id} value={item.id}>{tx("Attempt {number}", { number: index + 1 })} · {new Date(item.createdAt).toLocaleDateString(dateLocale())} · {tx(item.status)}</option>)}</select></label><p className="muted small">{tx("Leave this screen any time. Generation continues independently.")}</p></div>
    <Tabs id={tabsId} label={tx("Generation workspace panels")} items={items} value={panel} onChange={inspect} />
    <div className={`generation-grid${panel === "final" || panel === "compare" || panel === "history" ? " wide-main" : ""}`}><WorkflowTimeline run={run} post={post} /><div className="generation-main" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-tab-${panel}`} tabIndex={0}>
      {panel === "preview" && <PostPreview content={content} business={business} channel={post.channel} images={images} label={preview ? tx("Saved draft · V{version}", { version: preview.version }) : tx("Awaiting the first draft")} />}
      {panel === "audience" && <AudienceLab run={run} roundNumber={round} onRound={onRound} />}
      {panel === "research" && <ResearchPanel run={run} />}
      {panel === "compare" && <DraftComparison key={run?.id} run={run} />}
      {panel === "history" && <GenerationHistory postId={postId} providedRuns={data.runs} />}
      {panel === "final" && complete && <Review post={post} business={business} onBack={onClose} onChange={changed} onRegenerated={() => { setFollow(true); data.reload(); }} showHistory={false} originalContent={latest?.drafts.at(-1)?.content} rationale={latest?.drafts.at(-1)?.rationale} />}
    </div>{panel === "audience" ? <aside className="workspace-notebook"><PostPreview content={content} business={business} channel={post.channel} label={tx("Evaluated draft · V{version}", { version: inputVersion })} /><p className="methodology-note">{run?.agentActions?.length ? tx("The last evaluated draft is preserved. Review rounds stop when the feedback is sufficient or human review is needed.") : tx("Final V3 has no fourth audience review. Round 3 scores describe V2.")}</p></aside> : panel === "preview" ? <aside className="workspace-notebook"><ResearchPanel run={run} compact /></aside> : panel === "research" ? <aside className="workspace-notebook"><PostPreview content={content} business={business} channel={post.channel} /></aside> : null}</div>
  </section>;
}
