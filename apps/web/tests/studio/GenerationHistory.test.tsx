import { setLocale } from "../../src/shared/i18n";
import { AR } from "../../src/shared/i18n/ar";
// @vitest-environment jsdom
import { postsApi } from "../../src/features/posts/posts.api";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GenerationRun } from "@aou/shared";

import { GenerationHistory } from "../../src/features/posts";

beforeEach(() => setLocale("en"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("shows unavailable cultural audits and missing consistency as unavailable, not clearance", async () => {
  const run: GenerationRun = {
    id: "run", postId: "post", createdAt: "2026-12-07T00:00:00.000Z", status: "queued", feedback: "", evidence: [],
    next: "done", context: "", country: "EG", request: "A post", channel: "instagram", market: "", culture: "", creative: null,
    audience: null, drafts: [], rounds: [], error: null,
  };
  run.status = "completed";
  run.evidenceCollection = { status: "failed", added: 0, message: "Search unavailable" };
  run.audience = { createdAt: run.createdAt, basis: "hypothesis", evidence: [], personas: [], culturalAudit: { status: "incomplete", findings: [], consistency: [] } };
  run.drafts = [{ version: 0, content: { headline: "Initial draft", body: "Message", hashtags: [], imagePrompt: "Visual" }, rationale: "Initial synthesis", createdAt: run.createdAt }];
  run.rounds = [{ round: 1, draftVersion: 0, reviews: [], culturalAudit: { status: "incomplete", findings: [], consistency: [] }, diagnostics: {
    totalReviewers: 2, topMarkReviews: 0, scoredReviewers: 0, meanPairwiseDistance: null, scoreSpread: null, checkedReviewers: 0, consistentReviewers: 0, consistencyRate: null, similarOpinionPairs: 0,
  } }];
  vi.spyOn(postsApi, "generations").mockResolvedValue([run]);
  render(<GenerationHistory postId="post" />);
  expect(await screen.findByText(/Automatic research unavailable/)).toBeInTheDocument();
  expect(screen.getAllByText(/Cultural review unavailable/)).toHaveLength(1);
  fireEvent.click(screen.getByRole("tab", { name: "Review rounds" }));
  expect(screen.getByText(/Model consistency check: Unavailable/)).toBeInTheDocument();
  expect(screen.getByText(/Not enough scored reviewers/)).toBeInTheDocument();
  expect(screen.queryByText(/No issues flagged/)).not.toBeInTheDocument();
  act(() => setLocale("ar"));
  const rounds = screen.getByRole("tab", { name: "جولات المراجعة" });
  fireEvent.keyDown(rounds, { key: "ArrowLeft" });
  expect(screen.getByRole("tab", { name: "نسخ المنشور" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText(new RegExp(AR["Initial combined draft"]!))).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("tab", { name: "نسخ المنشور" }), { key: "Home" });
  expect(screen.getByRole("tab", { name: "شخصيات الجمهور" })).toHaveAttribute("aria-selected", "true");
});

it("shows a held post with the objection that stopped it", async () => {
  const run: GenerationRun = {
    id: "run", postId: "post", createdAt: "2026-12-07T00:00:00.000Z", status: "completed", feedback: "", evidence: [],
    next: "done", context: "", country: "EG", request: "A post", channel: "instagram", market: "", culture: "", creative: null,
    audience: null, drafts: [], rounds: [], error: null,
    held: { reason: "The last review round still objects, from Sara.", objections: [{ persona: "Sara", quote: "Fresh coffee, every morning", problem: "It never says what it costs." }] },
  };
  vi.spyOn(postsApi, "generations").mockResolvedValue([run]);
  render(<GenerationHistory postId="post" />);
  expect(await screen.findByText(/Held: the final round still objects/)).toBeInTheDocument();
  expect(screen.getByText(/It never says what it costs/)).toBeInTheDocument();
  expect(screen.getByText("Fresh coffee, every morning")).toBeInTheDocument();
});
