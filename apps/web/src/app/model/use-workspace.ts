import { useCallback, useEffect, useRef, useState } from "react";
import type { Business } from "@aou/shared";
import { businessApi } from "../../features/business/business.api";
import { ApiError, errorMessage } from "../../shared/api/http";
import { getToken, getUser, setToken, setUser, takeMetaReturnBusiness } from "../../shared/auth/session";
import type { Page } from "../../shared/model/workspace";
import { useBusinessData } from "./use-business-data";
import { goToPath, navigate, routePath, useRoute } from "../router";

/** Application-level coordination. Feature components own their local forms/actions. */
export function useWorkspace() {
  const [authed, setAuthed] = useState(!!getToken());
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [businessError, setBusinessError] = useState("");
  const [current, setCurrent] = useState<Business | null>(null);
  const route = useRoute();
  const page = route.page;
  // Read inside callbacks without making them change identity on every navigation.
  const routeRef = useRef(route);
  routeRef.current = route;
  const autoSelected = useRef(false);
  const request = useRef(0);
  const { d, refresh } = useBusinessData(current);

  const signOut = useCallback(() => {
    request.current++;
    autoSelected.current = false;
    setToken(null); setUser(null); setAuthed(false); setCurrent(null); setBusinesses(null); setBusinessError("");
    navigate({ page: "dashboard" }, { replace: true });
  }, []);
  const load = useCallback(async () => {
    const sequence = ++request.current;
    setBusinessError("");
    try {
      const rows = await businessApi.listBusinesses();
      if (sequence !== request.current) return;
      setBusinesses(rows);
      const currentRoute = routeRef.current;
      const metaReturn = currentRoute.page === "settings" && new URLSearchParams(window.location.search).has("meta");
      const returnedBusinessId = metaReturn ? takeMetaReturnBusiness() : null;
      const returnedBusiness = returnedBusinessId ? rows.find((business) => business.id === returnedBusinessId) : null;
      const returnToBusiness = !currentRoute.businessId ? returnedBusiness : null;
      if (!autoSelected.current && returnToBusiness) {
        autoSelected.current = true;
        setCurrent(returnToBusiness);
        const path = routePath({ page: currentRoute.page, businessId: returnToBusiness.id });
        goToPath(`${path}${window.location.search}`, { replace: true });
        return;
      }
      if (!autoSelected.current && rows.length === 1) {
        autoSelected.current = true;
        setCurrent(rows[0]!);
        // Put the business in the address so a refresh stays on it.
        if (!currentRoute.businessId) {
          const path = routePath({ page: currentRoute.page, businessId: rows[0]!.id });
          goToPath(`${path}${metaReturn ? window.location.search : ""}`, { replace: true });
        }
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

  // A business id in the address wins: that is what makes a pasted link open the right workspace.
  useEffect(() => {
    if (!businesses || !route.businessId) return;
    const fromUrl = businesses.find((b) => b.id === route.businessId);
    if (fromUrl && fromUrl.id !== current?.id) setCurrent(fromUrl);
  }, [businesses, route.businessId, current?.id]);

  const go = (next: Page) => navigate({ page: next, businessId: current?.id ?? route.businessId ?? null });
  const openPost = (postId: string | null) => navigate({ page: "studio", businessId: current?.id ?? null, postId });
  const pickBusiness = (value: string) => {
    if (value === "__new") { setCurrent(null); navigate({ page: "dashboard" }); return; }
    const picked = (businesses ?? []).find((b) => b.id === value) ?? null;
    setCurrent(picked);
    navigate({ page: "dashboard", businessId: picked?.id ?? null });
  };
  const openBusiness = (business: Business) => { setCurrent(business); navigate({ page: "dashboard", businessId: business.id }); };
  const addBusiness = (business: Business) => {
    setBusinesses((rows) => [...(rows ?? []), business]);
    setCurrent(business);
    navigate({ page: "business", businessId: business.id });
  };
  return {
    authed, user: getUser(), businesses, businessError, current, page, postId: route.postId, d, refresh, load, signOut,
    signIn: () => setAuthed(true), go, openPost, pickBusiness, openBusiness, addBusiness,
  };
}
