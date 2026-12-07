import { useCallback, useEffect, useState } from "react";
import type { GenerationRun, Post } from "@aou/shared";
import { postsApi } from "../posts.api";
import { ApiError, errorMessage } from "../../../shared/api/http";
import { getToken } from "../../../shared/auth/session";
import { useI18n } from "../../../shared/i18n";
import { WORKING } from "../../../shared/model/workspace";

interface Snapshot { postId: string; businessId: string; post: Post | null; runs: GenerationRun[]; failure: unknown; loading: boolean; polling: boolean }
export function usePostGeneration(postId: string, businessId: string) {
  useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot>({ postId, businessId, post: null, runs: [], failure: null, loading: true, polling: true });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const token = getToken();
    let active = true, failures = 0, terminalSeen = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;
    const valid = () => active && getToken() === token;
    const poll = async () => {
      if (!valid()) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(new Error("Network timeout")), 20000);
      try {
        const [post, runs] = await Promise.all([postsApi.post(postId, controller.signal), postsApi.generations(postId, controller.signal)]);
        if (!valid()) return;
        if (post.businessId !== businessId || runs.some(run => run.postId !== postId)) throw new ApiError(404, "not_found");
        const latest = runs.at(-1);
        const terminal = !WORKING.has(post.status) && (!latest || latest.status === "completed" || latest.status === "failed");
        const finished = terminal && terminalSeen;
        setSnapshot({ postId, businessId, post, runs, failure: null, loading: false, polling: !finished });
        failures = 0;
        if (finished) return;
        terminalSeen = terminal;
        timer = setTimeout(() => void poll(), terminal ? 250 : 2000);
      } catch (failure) {
        // Cancel the other half of a failed snapshot before scheduling another poll.
        controller.abort();
        if (!valid()) return;
        const stop = failure instanceof ApiError && [401, 403, 404].includes(failure.status);
        setSnapshot(previous => ({ ...(previous.postId === postId && previous.businessId === businessId ? previous : { postId, businessId, post: null, runs: [] }), failure, loading: false, polling: !stop }));
        if (!stop) timer = setTimeout(() => void poll(), Math.min(30000, 2000 * 2 ** failures++));
      } finally {
        clearTimeout(timeout);
      }
    };
    void poll();
    return () => { active = false; request?.abort(); clearTimeout(timer); };
  }, [postId, businessId, revision]);
  const matches = snapshot.postId === postId && snapshot.businessId === businessId;
  return { post: matches ? snapshot.post : null, runs: matches ? snapshot.runs : [], loading: !matches || snapshot.loading, polling: !matches || snapshot.polling, error: matches && snapshot.failure ? errorMessage(snapshot.failure) : null, reload };
}
