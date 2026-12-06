// @vitest-environment jsdom
import { postsApi } from "../../src/features/posts/posts.api";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { GenerationRun } from "@aou/shared";

import { GenerationHistory } from "../../src/features/posts";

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
    totalReviewers: 2, scoredReviewers: 0, meanPairwiseDistance: null, scoreSpread: null, checkedReviewers: 0, consistentReviewers: 0, consistencyRate: null, similarOpinionPairs: 0,
  } }];
  vi.spyOn(postsApi, "generations").mockResolvedValue([run]);
  render(<GenerationHistory postId="post" />);
  expect(await screen.findByText(/Automatic sources: failed/)).toBeInTheDocument();
  expect(screen.getAllByText(/Cultural review unavailable/)).toHaveLength(2);
  expect(screen.getByText(/Model consistency check: Unavailable/)).toBeInTheDocument();
  expect(screen.getByText(/Not enough scored reviewers/)).toBeInTheDocument();
  expect(screen.queryByText(/No issues flagged/)).not.toBeInTheDocument();
});
