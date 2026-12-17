// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Business } from "@aou/shared";
import { businessApi } from "../src/features/business/business.api";
import { setToken, setMetaReturnBusiness, takeMetaReturnBusiness } from "../src/shared/auth/session";
import { useWorkspace } from "../src/app/model/use-workspace";

vi.mock("../src/app/model/use-business-data", () => ({ useBusinessData: () => ({ d: { posts: [] }, refresh: vi.fn() }) }));
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.replaceState({}, "", "/"); setToken("session-a"); });
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); window.history.replaceState({}, "", "/"); vi.restoreAllMocks(); });

it("resets automatic business selection between signed-in accounts", async () => {
  const first = { id: "a", name: "A" } as Business;
  const second = { id: "b", name: "B" } as Business;
  vi.spyOn(businessApi, "listBusinesses").mockResolvedValueOnce([first]).mockResolvedValueOnce([second]);
  const { result } = renderHook(() => useWorkspace());
  await waitFor(() => expect(result.current.current?.id).toBe("a"));
  act(() => result.current.signOut());
  expect(result.current.authed).toBe(false);
  act(() => { setToken("session-b"); result.current.signIn(); });
  await waitFor(() => expect(result.current.current?.id).toBe("b"));
});

it("restores the originating business and Settings route after the Meta callback", async () => {
  const first = { id: "biz-1", name: "First" } as Business;
  const selected = { id: "biz-2", name: "Selected" } as Business;
  window.history.replaceState({}, "", "/settings?meta=connected&pages=5");
  setMetaReturnBusiness(selected.id);
  vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([first, selected]);

  const { result } = renderHook(() => useWorkspace());
  await waitFor(() => expect(result.current.current?.id).toBe(selected.id));

  expect(result.current.page).toBe("settings");
  expect(window.location.pathname).toBe("/b/biz-2/settings");
  expect(window.location.search).toBe("?meta=connected&pages=5");
  expect(takeMetaReturnBusiness()).toBeNull();
});

it("ignores an old account's business response after signing out", async () => {
  let finish!: (businesses: Business[]) => void;
  vi.spyOn(businessApi, "listBusinesses").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { result } = renderHook(() => useWorkspace());
  act(() => result.current.signOut());
  await act(async () => finish([{ id: "old", name: "Old account" } as Business]));
  expect(result.current.current).toBeNull();
  expect(result.current.businesses).toBeNull();
});


