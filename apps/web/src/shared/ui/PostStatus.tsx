import type { PostStatus as Status } from "@aou/shared";
import { useI18n } from "../i18n";

export const POST_LABELS: Record<Status, string> = { queued: "Queued", researching: "Researching", writing: "Writing", reviewing: "Persona review", draft_ready: "Ready for review", approved: "Approved", rejected: "Rejected", failed: "Failed", published: "Published" };
export function PostStatus({ status }: { status: Status }) {
  const { tx } = useI18n();
  return <span className={`status-label ${status === "failed" ? "bad" : status === "published" || status === "approved" ? "good" : status === "draft_ready" ? "warn" : "neutral"}`}><i aria-hidden="true" />{tx(POST_LABELS[status])}</span>;
}
