import { setLocale } from "../src/shared/i18n";
// @vitest-environment jsdom
import { businessApi } from "../src/features/business/business.api";
import { planningApi } from "../src/features/planning/planning.api";
import { postsApi } from "../src/features/posts/posts.api";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Business, BrandProfile } from "@aou/shared";
import { ApiError } from "../src/shared/api/http";
import { useBusinessData } from "../src/app/model/use-business-data";

const business = { id: "a", name: "A" } as Business;
beforeEach(() => { setLocale("en");
  vi.spyOn(businessApi, "profile").mockRejectedValue(new ApiError(404, "no_profile"));
  vi.spyOn(planningApi, "strategy").mockRejectedValue(new ApiError(404, "no_strategy"));
  vi.spyOn(planningApi, "calendar").mockResolvedValue([]);
  vi.spyOn(postsApi, "posts").mockResolvedValue([]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("treats only expected missing resources as an incomplete onboarding step", async () => {
  const { result } = renderHook(() => useBusinessData(business));
  await waitFor(() => expect(result.current.d.loaded).toBe(true));
  expect(result.current.d.profile).toBeNull(); expect(result.current.d.error).toBeUndefined();
});

it("surfaces failed requests, preserves loaded data and allows retry", async () => {
  const { result } = renderHook(() => useBusinessData(business));
  await waitFor(() => expect(result.current.d.loaded).toBe(true));
  vi.mocked(postsApi.posts).mockRejectedValueOnce(new Error("offline"));
  await act(() => result.current.refresh());
  expect(result.current.d.error).toContain("Network error");
  expect(result.current.d.loaded).toBe(true);
  await act(() => result.current.refresh());
  expect(result.current.d.error).toBeUndefined();
});

it("ignores a response from the previous business after switching", async () => {
  let resolveOld!: (p: BrandProfile) => void;
  vi.mocked(businessApi.profile).mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
  const { result, rerender } = renderHook(({ b }) => useBusinessData(b), { initialProps: { b: business } });
  rerender({ b: { ...business, id: "b" } });
  await waitFor(() => expect(result.current.d.loaded).toBe(true));
  await act(async () => { resolveOld({ summary: "Wrong business" } as BrandProfile); });
  expect(result.current.d.profile).toBeNull();
});

it("does not disguise authorization failures as absent profiles", async () => {
  vi.mocked(businessApi.profile).mockRejectedValue(new ApiError(401, "unauthorized"));
  const { result } = renderHook(() => useBusinessData(business));
  await waitFor(() => expect(result.current.d.error).toContain("sign in again"));
  expect(result.current.d.loaded).toBe(false);
});
