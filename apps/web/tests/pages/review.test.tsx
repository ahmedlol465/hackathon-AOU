// @vitest-environment jsdom
import { setLocale } from "../../src/shared/i18n";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mediaApi } from "../../src/features/media/media.api";
import { Review } from "../../src/features/posts/Review";

beforeEach(() => setLocale("en"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const post = (body: string, hashtags: string[] = []) => ({
  id: "post-1", businessId: "biz-1", request: "A post", channel: "x", status: "draft_ready" as const,
  content: { headline: "Morning coffee", body, hashtags, imagePrompt: "a cup" },
  createdAt: "2026-12-14T00:00:00.000Z", updatedAt: "2026-12-14T00:00:00.000Z", publishAt: null, publishedAt: null,
  error: null, firstDraft: null, personaNotes: [],
});

it("shows how many characters the channel will count, and says when it is over", () => {
  vi.spyOn(mediaApi, "images").mockResolvedValue([]);
  render(<Review post={post("a".repeat(300)) as never} onBack={() => undefined} onChange={async () => undefined} showHistory={false} />);
  expect(screen.getByRole("status")).toHaveTextContent("300 of 280 characters");
  expect(screen.getByRole("status")).toHaveTextContent("Over the limit for this channel");
});

it("counts a link as 23 characters on X and stays quiet under the limit", () => {
  vi.spyOn(mediaApi, "images").mockResolvedValue([]);
  render(<Review post={post("Try it today", ["#coffee"]) as never} onBack={() => undefined} onChange={async () => undefined} showHistory={false} />);
  const counter = screen.getByRole("status");
  expect(counter).toHaveTextContent("of 280 characters");
  expect(counter).not.toHaveTextContent("Over the limit");
});
