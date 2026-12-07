import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { businessApi } from "../../features/business/business.api";
import { ApiError, errorMessage } from "../../shared/api/http";
import { getToken, getUser, setToken, setUser } from "../../shared/auth/session";
import type { Page } from "../../shared/model/workspace";
import { useBusinessData } from "./use-business-data";

/** Application-level coordination. Feature components own their local forms/actions. */
export function useWorkspace() {
  const [authed, setAuthed] = useState(!!getToken());
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [businessError, setBusinessError] = useState("");
  const [current, setCurrent] = useState<Business | null>(null);
  const [page, setPage] = useState<Page>("dashboard");
  const autoSelected = useRef(false);
  const request = useRef(0);
  const { d, refresh } = useBusinessData(current);

  const signOut = useCallback(() => {
    request.current++;
    autoSelected.current = false;
    setToken(null); setUser(null); setAuthed(false); setCurrent(null); setBusinesses(null); setBusinessError(""); setPage("dashboard");
  }, []);
  const load = useCallback(async () => {
    const sequence = ++request.current;
    setBusinessError("");
    try {
      const rows = await businessApi.listBusinesses();
      if (sequence !== request.current) return;
      setBusinesses(rows);
      if (!autoSelected.current && rows.length === 1) { autoSelected.current = true; setCurrent(rows[0]!); }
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

  const pickBusiness = (value: string) => {
    if (value === "__new") { setCurrent(null); setPage("dashboard"); return; }
    setCurrent((businesses ?? []).find((b) => b.id === value) ?? null);
  };
  const openBusiness = (business: Business) => { setCurrent(business); setPage("dashboard"); };
  const addBusiness = (business: Business) => { setBusinesses((rows) => [...(rows ?? []), business]); setCurrent(business); setPage("business"); };
  return {
    authed, user: getUser(), businesses, businessError, current, page, d, refresh, load, signOut,
    signIn: () => setAuthed(true), go: setPage, pickBusiness, openBusiness, addBusiness,
  };
}
