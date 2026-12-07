import { useI18n } from "../../shared/i18n";
import { analyticsApi } from "../analytics/analytics.api";
import { useState, type FormEvent } from "react";
import type { PostMetrics } from "@aou/shared";

import { useAction } from "../../shared/hooks/useAction";

export function MetricsForm({ postId, initial, busy, onSaved }: { postId: string; initial: PostMetrics | null; busy: boolean; onSaved: (m: PostMetrics) => void }) {
  const { tx } = useI18n();
  const [form, setForm] = useState({
    reach: String(initial?.reach ?? ""), likes: String(initial?.likes ?? ""),
    comments: String(initial?.comments ?? ""), shares: String(initial?.shares ?? ""), notes: initial?.notes ?? "",
  });
  const { error, run } = useAction();
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const m = await run(() => analyticsApi.saveMetrics(postId, { reach: num(form.reach), likes: num(form.likes), comments: num(form.comments), shares: num(form.shares), ...(form.notes.trim() ? { notes: form.notes.trim() } : {}) }));
    if (m) onSaved(m);
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <form className="metrics-form" onSubmit={save}>
      <label>{tx("Reach")}<input inputMode="numeric" value={form.reach} onChange={set("reach")} aria-label={tx("Reach")} /></label>
      <label>{tx("Likes")}<input inputMode="numeric" value={form.likes} onChange={set("likes")} aria-label={tx("Likes")} /></label>
      <label>{tx("Comments")}<input inputMode="numeric" value={form.comments} onChange={set("comments")} aria-label={tx("Comments")} /></label>
      <label>{tx("Shares")}<input inputMode="numeric" value={form.shares} onChange={set("shares")} aria-label={tx("Shares")} /></label>
      <label className="wide">{tx("Notes")}<input value={form.notes} onChange={set("notes")} aria-label={tx("Notes")} placeholder={tx("What worked? (optional)")} /></label>
      <div className="wide">
        <button type="submit" disabled={busy}>{tx("Save results")}</button>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
    </form>
  );
}
