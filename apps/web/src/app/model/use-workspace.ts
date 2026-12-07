import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { businessApi } from "../../features/business/business.api";
import { ApiError, errorMessage } from "../../shared/api/http";
import { getToken, getUser, setToken, setUser } from "../../shared/auth/session";
import type { Page } from "../../shared/model/workspace";
import { useBusinessData } from "./use-business-data";
import { readLocation, saveLocation } from "./workspace-location";

/** Application-level coordination. Feature components own their local forms/actions. */
export function useWorkspace() {
  const [authed, setAuthed] = useState(!!getToken());
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [businessError, setBusinessError] = useState("");
  const [current, setCurrent] = useState<Business | null>(null);
  const [page, setPage] = useState<Page>(() => readLocation(getUser()?.email)?.page ?? "dashboard");
  const [selectedPostId, setSelectedPostId] = useState<string | null>(() => readLocation(getUser()?.email)?.postId ?? null);
  const autoSelected = useRef(false);
  const request = useRef(0);
  const { d, refresh } = useBusinessData(current);

  const signOut = useCallback(() => {
    request.current++;
    autoSelected.current = false;
    saveLocation(getUser()?.email, null);
    setToken(null); setUser(null); setAuthed(false); setCurrent(null); setBusinesses(null); setBusinessError(""); setPage("dashboard"); setSelectedPostId(null);
  }, []);
  const load = useCallback(async () => {
    const sequence = ++request.current;
    setBusinessError("");
    try {
      const rows = await businessApi.listBusinesses();
      if (sequence !== request.current) return;
      setBusinesses(rows);
      if (!autoSelected.current) {
        const saved = readLocation(getUser()?.email);
        const restored = rows.find(row => row.id === saved?.businessId);
        if (restored || rows.length === 1) { autoSelected.current = true; setCurrent(restored ?? rows[0]!); }
        if (saved && !restored) { setPage("dashboard"); setSelectedPostId(null); }
      }
    } catch (e) {
      if (sequence !== request.current) return;
      if (e instanceof ApiError && e.status === 401) signOut();
      else setBusinessError(errorMessage(e));
    }
  }, [signOut]);
  useEffect(() => {
    if (authed) void load();
    return () => { request.current++; };
  }, [authed, load]);
  useEffect(() => { if (authed && current) saveLocation(getUser()?.email, { businessId: current.id, page, postId: selectedPostId }); }, [authed, current, page, selectedPostId]);

  const pickBusiness = (value: string) => {
    setSelectedPostId(null);
    if (value === "__new") { setCurrent(null); setPage("dashboard"); return; }
    setCurrent((businesses ?? []).find((b) => b.id === value) ?? null);
  };
  const openBusiness = (business: Business) => { setCurrent(business); setPage("dashboard"); setSelectedPostId(null); };
  const addBusiness = (business: Business) => { setBusinesses((rows) => [...(rows ?? []), business]); setCurrent(business); setPage("business"); };
  return {
    authed, user: getUser(), businesses, businessError, current, page, selectedPostId, d, refresh, load, signOut,
    openPost: (id: string | null) => { setSelectedPostId(id); setPage("studio"); },
    signIn: () => { const saved = readLocation(getUser()?.email); setPage(saved?.page ?? "dashboard"); setSelectedPostId(saved?.postId ?? null); setAuthed(true); }, go: setPage, pickBusiness, openBusiness, addBusiness,
  };
}
