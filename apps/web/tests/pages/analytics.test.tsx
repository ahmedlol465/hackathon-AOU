// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Analytics } from "../../src/features/analytics/Analytics";
import { analyticsApi } from "../../src/features/analytics/analytics.api";
import { ApiError } from "../../src/shared/api/http";
import { business, metrics } from "../support/fixtures";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const insights = {
  measuredPosts: 2,
  topPosts: [
    { postId: "p1", request: "announce winter menu", channel: "instagram", externalUrl: "https://instagram.com/p/1", metrics: metrics({ reach: 1200, likes: 80, comments: 4, shares: 2 }) },
    { postId: "p2", request: "latte art", channel: "facebook", externalUrl: null, metrics: metrics({ postId: "p2", reach: 300, likes: 10, comments: 0, shares: 0 }) },
  ],
};
const usage = { calls: 12, errors: 1, byModel: { "free-model": { calls: 12, promptTokens: 4000, completionTokens: 900, errors: 1 } } };

describe("analytics page", () => {
  it("asks for a business first when the workspace has none", () => {
    render(<Analytics business={null} />);
    expect(screen.getByText("No business yet")).toBeInTheDocument();
  });

  it("totals reach and engagement, ranks posts and shows AI usage", async () => {
    vi.spyOn(analyticsApi, "insights").mockResolvedValue(insights);
    vi.spyOn(analyticsApi, "usage").mockResolvedValue(usage);
    render(<Analytics business={business} />);

    expect(await screen.findByText("Total reach")).toBeInTheDocument();
    expect(screen.getByText("1,500")).toBeInTheDocument();          // 1200 + 300 reach
    expect(screen.getByText("96")).toBeInTheDocument();             // (80+4+2) + (10+0+0)
    expect(screen.getByText("Posts measured").nextSibling).toHaveTextContent("2");
    expect(screen.getByText("AI calls").nextSibling).toHaveTextContent("12");

    const ranks = screen.getAllByText(/^#\d$/).map((n) => n.textContent);
    expect(ranks).toEqual(["#1", "#2"]);
    expect(screen.getByText("announce winter menu")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "view post" })).toHaveAttribute("href", "https://instagram.com/p/1");
    expect(screen.getByText("free-model")).toBeInTheDocument();
    expect(screen.getByText(/12 calls · 4,000 prompt tokens · 900 completion tokens · 1 errors/)).toBeInTheDocument();
  });

  it("explains the empty state when nothing has been measured", async () => {
    vi.spyOn(analyticsApi, "insights").mockResolvedValue({ measuredPosts: 0, topPosts: [] });
    vi.spyOn(analyticsApi, "usage").mockResolvedValue({ calls: 0, errors: 0, byModel: {} });
    render(<Analytics business={business} />);
    expect(await screen.findByText("No results yet")).toBeInTheDocument();
    expect(screen.getByText("No AI calls yet")).toBeInTheDocument();
    expect(screen.getByText("Total reach").nextSibling).toHaveTextContent("0");
  });

  it("surfaces a failed load instead of showing zeros", async () => {
    vi.spyOn(analyticsApi, "insights").mockRejectedValue(new ApiError(500, "internal_error"));
    vi.spyOn(analyticsApi, "usage").mockResolvedValue(usage);
    render(<Analytics business={business} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
    expect(screen.queryByText("Total reach")).not.toBeInTheDocument();
  });

  it("reloads when the selected business changes", async () => {
    const spy = vi.spyOn(analyticsApi, "insights").mockResolvedValue(insights);
    vi.spyOn(analyticsApi, "usage").mockResolvedValue(usage);
    const { rerender } = render(<Analytics business={business} />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith("biz-1"));
    rerender(<Analytics business={{ ...business, id: "biz-2", name: "Second" }} />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith("biz-2"));
  });
});
