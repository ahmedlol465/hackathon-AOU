import { businessApi } from "../../features/business/business.api";
import { planningApi } from "../../features/planning/planning.api";
import { postsApi } from "../../features/posts/posts.api";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { ApiError, errorMessage } from "../../shared/api/http";
import { WORKING, type BizData } from "../../shared/model/workspace";
const EMPTY: BizData = { loaded: false, profile: null, strategy: null, calendar: [], posts: [] };

/** Loads everything the screens need for one business, and keeps posts fresh while the agents work. */
export function useBusinessData(business: Business | null) {
  const [snapshot, setSnapshot] = useState<{ id: string | undefined; data: BizData }>({ id: business?.id, data: EMPTY });
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const id = business?.id;
  const currentId = useRef(id);
  currentId.current = id;
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    if (!id) return;
    const request = ++sequence.current;
    const optional = async <T,>(load: () => Promise<T>, code: string) => {
      try { return await load(); }
      catch (e) { if (e instanceof ApiError && e.status === 404 && e.code === code) return null; throw e; }
    };
    try {
      const [profile, strategy, calendar, posts] = await Promise.all([
        optional(() => businessApi.profile(id), "no_profile"), optional(() => planningApi.strategy(id), "no_strategy"), planningApi.calendar(id), postsApi.posts(id),
      ]);
      if (currentId.current === id && sequence.current === request) setSnapshot({ id, data: { loaded: true, profile, strategy, calendar, posts } });
    } catch (e) {
      if (currentId.current === id && sequence.current === request) setSnapshot(old => ({ id, data: { ...(old.id === id ? old.data : EMPTY), error: errorMessage(e) } }));
    }
  }, [id]);

  const d = snapshot.id === id ? snapshot.data : EMPTY;
  useEffect(() => { setSnapshot({ id, data: EMPTY }); void refresh(); return () => { sequence.current++; }; }, [refresh, id]);
  useEffect(() => {
    clearTimeout(timer.current);
    if (d.posts.some((p) => WORKING.has(p.status))) timer.current = setTimeout(() => void refresh(), 2000);
    return () => clearTimeout(timer.current);
  }, [d, refresh]);
  return { d, refresh };
}
