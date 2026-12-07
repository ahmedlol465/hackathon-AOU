// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GenerationWorkspace } from "../../src/features/posts/generation/GenerationWorkspace";
import { Studio } from "../../src/features/posts/Studio";
import { postsApi } from "../../src/features/posts/posts.api";
import { mediaApi } from "../../src/features/media/media.api";
import { setToken } from "../../src/shared/auth/session";
import { setLocale } from "../../src/shared/i18n";
import type { BizData } from "../../src/shared/model/workspace";
import { business, completedRun, content, post, round, run } from "./fixtures";

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers(); setLocale("en"); setToken("account-a"); vi.spyOn(mediaApi, "images").mockResolvedValue([]); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

it("reveals only recorded verdicts, keeps an inspected round pinned, and announces completion", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockResolvedValue(post());
  const history = vi.spyOn(postsApi, "generations").mockResolvedValue([run({ rounds: [round(1, 1)] })]);
  render(<GenerationWorkspace postId="post-a" business={business} onClose={vi.fn()} refresh={vi.fn().mockResolvedValue(undefined)} />);
  await tick();
  expect(screen.getByRole("region", { name: "Audience Lab" })).toBeInTheDocument();
  expect(screen.getByText("Recorded feedback 1 from Sara")).toBeInTheDocument();
  expect(screen.getByText("Awaiting this review. No opinion has been recorded yet.")).toBeInTheDocument();
  expect(screen.queryByText("Recorded feedback 1 from Omar")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Round 1" }));
  history.mockResolvedValue([run({ next: "review", drafts: completedRun().drafts.slice(0, 2), rounds: [round(1), round(2, 1)] })]);
  await tick(2000);
  expect(screen.getByRole("tab", { name: "Round 1" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByText("Recorded feedback 2 from Sara")).not.toBeInTheDocument();
  act(() => setLocale("ar"));
  expect(document.documentElement.dir).toBe("rtl");
  expect(screen.getByRole("tab", { name: "الجولة الأولى" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("Recorded feedback 1 from Sara")).toBeInTheDocument();
  act(() => setLocale("en"));
  fetchPost.mockResolvedValue(post({ status: "draft_ready", content: content(3) })); history.mockResolvedValue([completedRun()]);
  await tick(2000);
  expect(screen.getByText("Your final draft is ready.")).toBeInTheDocument();
  expect(screen.queryByTestId("post")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open final review" }));
  expect(screen.getByTestId("post")).toHaveTextContent("Saved headline 3");
  expect(screen.getAllByText("Final V3 has no fourth audience review. Round 3 scores describe V2.").length).toBeGreaterThan(0);
});

it("shows incomplete verdicts without adding scores or counting an approval", async () => {
  const partial = round(1); partial.reviews[1] = { persona: "Omar", status: "incomplete", approve: null, opinion: "Review unavailable; no approval inferred." };
  vi.spyOn(postsApi, "post").mockResolvedValue(post());
  vi.spyOn(postsApi, "generations").mockResolvedValue([run({ rounds: [partial] })]);
  render(<GenerationWorkspace postId="post-a" business={business} onClose={vi.fn()} refresh={vi.fn().mockResolvedValue(undefined)} />);
  await tick();
  const matrix = screen.getByRole("table");
  const reviewer = within(matrix).getAllByRole("row")[2]!;
  expect(reviewer).toHaveTextContent("Review incomplete");
  expect(within(reviewer).queryByText("Approved")).not.toBeInTheDocument();
  expect(within(reviewer).getAllByLabelText("Not available")).toHaveLength(3);
});

it("retries the same failed post/attempt and reopens live progress without creating another post", async () => {
  const fetchPost = vi.spyOn(postsApi, "post").mockResolvedValue(post({ status: "failed", error: "Invalid agent output" }));
  const history = vi.spyOn(postsApi, "generations").mockResolvedValue([run({ status: "failed", next: "review", error: "Invalid agent output" })]);
  const retry = vi.spyOn(postsApi, "retryPost").mockResolvedValue(post({ status: "queued" }));
  const submit = vi.spyOn(postsApi, "requestPost");
  render(<GenerationWorkspace postId="post-a" business={business} onClose={vi.fn()} refresh={vi.fn().mockResolvedValue(undefined)} />);
  await tick();
  fetchPost.mockResolvedValue(post()); history.mockResolvedValue([run()]);
  fireEvent.click(screen.getByRole("button", { name: "Retry saved attempt" }));
  await tick();
  expect(retry).toHaveBeenCalledWith("post-a"); expect(submit).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Generation attempt")).toHaveValue("run-a");
});

it("opens the exact returned ID for a calendar-origin request while another job exists", async () => {
  const open = vi.fn();
  vi.spyOn(postsApi, "requestPost").mockResolvedValue(post({ id: "actual-returned-id", status: "queued" }));
  const d: BizData = { loaded: true, profile: { summary: "Brand", audience: "Students", tone: ["warm"], valueProps: ["quiet"], competitors: [], goals: ["visits"], colors: [] }, strategy: { status: "approved", strategy: { positioning: "Quiet coffee", pillars: [{ name: "Study", description: "Quiet study" }], channels: ["instagram"], postsPerWeek: 2, kpis: ["visits"] } }, calendar: [{ id: "idea", businessId: business.id, date: "2026-12-07", channel: "instagram", pillar: "Study", topic: "Quiet corner", status: "approved" }], posts: [post({ id: "unrelated-newest-job", status: "queued" })] };
  render(<Studio business={business} d={d} refresh={vi.fn().mockResolvedValue(undefined)} go={vi.fn()} selectedPostId={null} onOpenPost={open} />);
  fireEvent.click(screen.getByRole("button", { name: "Draft post: Quiet corner" })); await tick();
  expect(open).toHaveBeenCalledWith("actual-returned-id");
  expect(open).not.toHaveBeenCalledWith("unrelated-newest-job");
});
