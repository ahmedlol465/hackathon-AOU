import type { GenerationRun, Post } from "@aou/shared";
import { useI18n } from "../../../shared/i18n";
import { Icon } from "../../../shared/ui";
import { workflowStages } from "./model";

export function WorkflowTimeline({ run, post }: { run: GenerationRun | null; post: Post | null }) {
  const { tx } = useI18n();
  const stages = workflowStages(run, post);
  return <aside className="workflow-rail"><div className="rail-heading"><span className="eyebrow">{tx("The process")}</span><span className="numeric">{tx("{done} / {total} checkpoints", { done: stages.filter(stage => stage.complete).length, total: stages.length })}</span></div><ol className="workflow-timeline" aria-label={tx("Generation workflow")}>{stages.map((stage, index) => <li key={stage.id} className={`${stage.complete ? "complete" : stage.current ? "current" : "pending"}${stage.attention ? " attention" : ""}`} aria-current={stage.current ? "step" : undefined}><span className="timeline-point">{stage.complete ? <Icon name={stage.attention ? "dot" : "check"} size={11} /> : String(index + 1).padStart(2, "0")}</span><span>{tx(stage.label)}{stage.current && <small>{run?.status === "failed" ? tx("Needs retry") : tx("Awaiting results")}</small>}</span></li>)}</ol><p className="muted small">{tx("Progress reflects saved results, not live model reasoning.")}</p></aside>;
}
