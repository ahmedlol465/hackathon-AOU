// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Business } from "@aou/shared";
import { businessApi } from "../src/features/business/business.api";
import { setToken, setUser } from "../src/shared/auth/session";
import { saveLocation } from "../src/app/model/workspace-location";
import { useWorkspace } from "../src/app/model/use-workspace";

vi.mock("../src/app/model/use-business-data", () => ({ useBusinessData: () => ({ d: { posts: [] }, refresh: vi.fn() }) }));
beforeEach(() => { localStorage.clear(); setToken("session-a"); });
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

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

it("ignores an old account's business response after signing out", async () => {
  let finish!: (businesses: Business[]) => void;
  vi.spyOn(businessApi, "listBusinesses").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { result } = renderHook(() => useWorkspace());
  act(() => result.current.signOut());
  await act(async () => finish([{ id: "old", name: "Old account" } as Business]));
  expect(result.current.current).toBeNull();
  expect(result.current.businesses).toBeNull();
});

it("restores the actual business and selected post after refresh without crossing accounts", async () => {
  setUser({ name: "Mariam", email: "mariam@example.com" });
  saveLocation("mariam@example.com", { businessId: "b", page: "studio", postId: "saved-post" });
  vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([{ id: "a", name: "A" }, { id: "b", name: "B" }] as Business[]);
  const { result } = renderHook(() => useWorkspace());
  await waitFor(() => expect(result.current.current?.id).toBe("b"));
  expect(result.current.selectedPostId).toBe("saved-post"); expect(result.current.page).toBe("studio");
  act(() => result.current.signOut());
  act(() => { setUser({ name: "Other", email: "other@example.com" }); setToken("other-session"); result.current.signIn(); });
  await waitFor(() => expect(result.current.businesses).toHaveLength(2));
  expect(result.current.selectedPostId).toBeNull(); expect(result.current.current).toBeNull();
});
