// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Business } from "@aou/shared";
import { Analytics } from "../src/features/analytics/Analytics";
import { analyticsApi } from "../src/features/analytics/analytics.api";
import { setLocale } from "../src/shared/i18n";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("ignores analytics responses from the previous business after switching", async () => {
  setLocale("en");
  let finish!: (value: Awaited<ReturnType<typeof analyticsApi.insights>>) => void;
  vi.spyOn(analyticsApi, "insights").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue({ measuredPosts: 0, topPosts: [] });
  vi.spyOn(analyticsApi, "usage").mockResolvedValue({ calls: 0, errors: 0, byModel: {} });
  const { rerender } = render(<Analytics business={{ id: "a" } as Business} />);
  rerender(<Analytics business={{ id: "b" } as Business} />);
  expect(await screen.findByText("No results yet")).toBeInTheDocument();
  await act(async () => finish({ measuredPosts: 1, topPosts: [{ postId: "old", request: "Previous business", channel: "instagram", metrics: { reach: 20, likes: 1, comments: 0, shares: 0, notes: "", postId: "old", businessId: "a", recordedAt: new Date().toISOString() }, externalUrl: null }] }));
  expect(screen.queryByText("Previous business")).not.toBeInTheDocument();
});

