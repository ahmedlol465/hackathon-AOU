// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Post } from "@aou/shared";
import { postsApi } from "../../src/features/posts/posts.api";
import { usePostGeneration } from "../../src/features/posts/generation/use-post-generation";
import { ApiError } from "../../src/shared/api/http";
import { setToken } from "../../src/shared/auth/session";
import { setLocale } from "../../src/shared/i18n";
import { completedRun, content, post, round, run } from "./fixtures";
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers(); setLocale("en"); setToken("account-a"); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); });

it("never overlaps selected-post polls, aborts on unmount and ignores late responses", async () => {
  let resolve!: (value: Post) => void;
  const fetchPost = vi.spyOn(postsApi, "post").mockImplementation(() => new Promise(finish => { resolve = finish; }));
  vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  const { result, unmount } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick(10000); expect(fetchPost).toHaveBeenCalledTimes(1);
  const signal = fetchPost.mock.calls[0]![1]!;
  unmount(); expect(signal.aborted).toBe(true);
  await act(async () => resolve(post()));
  expect(result.current.post).toBeNull();
});
it("reveals individual persisted verdicts and confirms the final snapshot before stopping", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockResolvedValue(post());
  const history = vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  const { result } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick(); expect(result.current.runs[0]!.rounds).toHaveLength(0);
  history.mockResolvedValue([run({ rounds: [round(1, 1)] })]);
  await tick(2000); expect(result.current.runs[0]!.rounds[0]!.reviews).toHaveLength(1);
  history.mockResolvedValue([completedRun()]); fetchPost.mockResolvedValue(post({ status: "draft_ready", content: content(3) }));
  await tick(2000); expect(result.current.polling).toBe(true);
  await tick(250); expect(result.current.polling).toBe(false);
  const count = fetchPost.mock.calls.length; await tick(30000); expect(fetchPost).toHaveBeenCalledTimes(count);
});
it("rejects cross-business data and stops on an ownership failure", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockResolvedValue(post({ businessId: "foreign-business" }));
  vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  const { result } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick(); expect(result.current.post).toBeNull(); expect(result.current.error).toBeTruthy();
  await tick(30000); expect(fetchPost).toHaveBeenCalledTimes(1);
});
it("keeps saved results across a temporary failure and backs off before reconnecting", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockResolvedValue(post());
  vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  const { result } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick(); fetchPost.mockRejectedValue(new Error("offline"));
  await tick(2000); expect(result.current.post?.id).toBe("post-a"); expect(result.current.error).toContain("Network error");
  await tick(2000); expect(fetchPost).toHaveBeenCalledTimes(3);
  await tick(2000); expect(fetchPost).toHaveBeenCalledTimes(3);
  fetchPost.mockResolvedValue(post()); await tick(2000); expect(result.current.error).toBeNull();
});
it("does not apply responses from the old post/account when switching or signing out", async () => {
  let finish!: (value: Post) => void;
  vi.spyOn(postsApi, "post").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(post({ id: "post-b", businessId: "business-b" }));
  vi.spyOn(postsApi, "generations").mockImplementation(async id => [run({ postId: id })]);
  const { result, rerender } = renderHook(({ id, businessId }) => usePostGeneration(id, businessId), { initialProps: { id: "post-a", businessId: "business-a" } });
  rerender({ id: "post-b", businessId: "business-b" }); await tick();
  await act(async () => finish(post())); expect(result.current.post?.id).toBe("post-b");
  setToken(null); await tick(2000); expect(result.current.post?.id).toBe("post-b");
});
it("stops unauthorized polling and allows retry to resume the same selected post", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockRejectedValue(new ApiError(401, "unauthorized"));
  vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  const { result } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick(); await tick(8000); expect(fetchPost).toHaveBeenCalledTimes(1);
  fetchPost.mockResolvedValue(post()); act(() => result.current.reload()); await tick();
  expect(result.current.post?.id).toBe("post-a"); expect(result.current.polling).toBe(true);
});

it("cancels the companion request on a failed snapshot before reconnecting", async () => {
  vi.spyOn(postsApi, "post").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(post());
  const history = vi.spyOn(postsApi, "generations").mockImplementationOnce((_id, signal) => new Promise((_resolve, reject) => {
    signal!.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
  })).mockResolvedValue([run()]);
  const { result } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick();
  expect(history.mock.calls[0]![1]!.aborted).toBe(true);
  await tick(2000);
  expect(history.mock.calls[1]![1]!.aborted).toBe(false);
  expect(result.current.post?.id).toBe("post-a");
});

it("times out a stalled snapshot and reconnects without discarding saved results", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockResolvedValue(post());
  vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  const { result } = renderHook(() => usePostGeneration("post-a", "business-a"));
  await tick();
  fetchPost.mockImplementationOnce((_id, signal) => new Promise((_resolve, reject) => {
    signal!.addEventListener("abort", () => reject(signal!.reason), { once: true });
  }));
  await tick(22000);
  expect(result.current.error).toBeTruthy();
  expect(result.current.post?.id).toBe("post-a");
  await tick(2000);
  expect(result.current.error).toBeNull();
});
