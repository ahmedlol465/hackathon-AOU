import { useEffect, useRef, useState } from "react";
import { planningApi } from "./planning.api";
import { errorMessage } from "../../shared/api/http";

export const WORKSPACE_MIN_DURATION_MS = 20000;
interface Attempt { businessId: string; startedAt: number; saved: boolean; work: Promise<void> }

/** Real request time counts toward the minimum; a slow provider never adds another 20 seconds. */
export function useWorkspaceCreation(businessId: string, ready: boolean, hasStrategy: boolean, refresh: () => Promise<void>, onReady: () => void) {
  const [phase, setPhase] = useState<"creating" | "preparing" | "error">("creating");
  const [failure, setFailure] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const attempt = useRef<Attempt | null>(null);
  const latest = useRef({ refresh, onReady, hasStrategy });
  latest.current = { refresh, onReady, hasStrategy };

  useEffect(() => {
    if (!ready) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!attempt.current || attempt.current.businessId !== businessId) {
      if (latest.current.hasStrategy) { latest.current.onReady(); return; }
      const job: Attempt = { businessId, startedAt: Date.now(), saved: false, work: Promise.resolve() };
      // StrictMode's effect replay reuses this request instead of calling the provider twice.
      job.work = Promise.resolve().then(() => planningApi.makeStrategy(businessId)).then(() => { job.saved = true; });
      attempt.current = job;
    }
    const job = attempt.current;
    setPhase(job.saved ? "preparing" : "creating"); setFailure(null);
    void (async () => {
      try {
        await job.work;
        if (!active) return;
        setPhase("preparing");
        await latest.current.refresh();
        if (!active) return;
        const remaining = Math.max(0, WORKSPACE_MIN_DURATION_MS - (Date.now() - job.startedAt));
        if (!remaining) latest.current.onReady();
        else timer = setTimeout(() => { if (active) latest.current.onReady(); }, remaining);
      } catch (error) {
        if (active) { setFailure(error); setPhase("error"); }
      }
    })();
    return () => { active = false; clearTimeout(timer); };
    // A strategy arriving in refreshed props must not bypass the remaining presentation time.
  }, [businessId, ready, revision]);

  const retry = () => {
    // A refresh failure must not regenerate a strategy that has already been saved.
    if (!attempt.current?.saved) attempt.current = null;
    setRevision(value => value + 1);
  };
  return { phase, error: failure ? errorMessage(failure) : null, retry, saved: attempt.current?.saved ?? false };
}
