// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "../../src/features/dashboard/Dashboard";
import { business, data, entry, post, strategy } from "../support/fixtures";

afterEach(cleanup);

const renderDashboard = (over = {}) => {
  const go = vi.fn();
  const d = data(over);
  render(<Dashboard name="Ann Lee" business={business} d={d} go={go} />);
  return { go, d };
};

describe("dashboard page", () => {
  it("shows a loading state until the workspace data arrives", () => {
    render(<Dashboard name="Ann" business={business} d={data({ loaded: false })} go={vi.fn()} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText(/Welcome back/)).not.toBeInTheDocument();
  });

  it("points a brand-new account at the interview", async () => {
    const { go } = renderDashboard({ profile: null, strategy: null, calendar: [] });
    expect(screen.getByRole("heading", { name: /Welcome back, Ann/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue setup" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Open Brand profile" }));
    expect(go).toHaveBeenCalledWith("business");
  });

  it("sends the user to the creating screen while the strategy is still missing", async () => {
    const { go } = renderDashboard({ strategy: null, calendar: [] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Open Marketing strategy" }));
    expect(go).toHaveBeenCalledWith("creating");
  });

  it("sends a drafted strategy to the plan for approval", async () => {
    const { go } = renderDashboard({ strategy: { ...strategy, status: "draft" } });
    expect(screen.getByRole("button", { name: "Continue setup" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Open Marketing strategy" }));
    expect(go).toHaveBeenCalledWith("plan");
  });

  it("asks for calendar approval once the strategy is approved", async () => {
    const { go } = renderDashboard({ calendar: [entry()] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Open Content calendar" }));
    expect(go).toHaveBeenCalledWith("plan");
  });

  it("counts posts waiting for review and links to the studio", async () => {
    const { go } = renderDashboard({
      calendar: [entry({ status: "approved" })],
      posts: [post({ id: "p1" }), post({ id: "p2" }), post({ id: "p3", status: "approved" })],
    });
    expect(screen.getByText("Awaiting review").nextSibling).toHaveTextContent("2");
    await userEvent.setup().click(screen.getByRole("button", { name: "View all" }));
    expect(go).toHaveBeenCalledWith("studio");
  });

  it("shows real counts for content and published posts", () => {
    renderDashboard({ calendar: [entry({ id: "e1" })], posts: [post(), post({ id: "p2", status: "published" })] });
    const metrics = [...document.querySelectorAll(".metric-item")].map((item) => item.textContent ?? "");
    expect(metrics.find((text) => text.startsWith("Content pieces"))).toContain("2");
    expect(metrics.find((text) => text.startsWith("Published"))).toContain("1");
    expect(metrics.find((text) => text.startsWith("Active generations"))).toContain("0");
  });

  it("lists the next four calendar entries", () => {
    const calendar = Array.from({ length: 7 }, (_, i) => entry({ id: `e${i}`, date: `2026-12-${String(20 - i).padStart(2, "0")}`, topic: `Topic ${i}` }));
    renderDashboard({ calendar });
    const list = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(list).toHaveLength(4);
    expect(list[0]).toContain("Topic 0");
    expect(list[3]).toContain("Topic 3");
  });

  it("explains the empty calendar instead of showing an empty list", () => {
    renderDashboard({ calendar: [] });
    expect(screen.getByText("Your approved strategy is the starting point for a content calendar.")).toBeInTheDocument();
  });
});
