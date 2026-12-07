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
    expect(screen.getByRole("heading", { name: "Welcome back, Ann!" })).toBeInTheDocument();
    expect(screen.getByText("Next: finish your brand interview")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Go there/ }));
    expect(go).toHaveBeenCalledWith("business");
  });

  it("sends the user to the creating screen while the strategy is still missing", () => {
    renderDashboard({ strategy: null, calendar: [] });
    expect(screen.getByText("Next: create your marketing plan")).toBeInTheDocument();
  });

  it("asks for strategy approval before the calendar", () => {
    renderDashboard({ strategy: { ...strategy, status: "draft" } });
    expect(screen.getByText("Next: review and approve your strategy")).toBeInTheDocument();
  });

  it("asks for calendar approval once the strategy is approved", () => {
    renderDashboard({ calendar: [entry()] });
    expect(screen.getByText("Next: generate and approve your calendar")).toBeInTheDocument();
  });

  it("counts posts waiting for review and links to the studio", async () => {
    const { go } = renderDashboard({
      calendar: [entry({ status: "approved" })],
      posts: [post({ id: "p1" }), post({ id: "p2" }), post({ id: "p3", status: "approved" })],
    });
    expect(screen.getByText("2 posts are waiting for your review")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Review/ }));
    expect(go).toHaveBeenCalledWith("studio");
  });

  it("shows real counts for content and calendar, and marks engagement as not ready", () => {
    renderDashboard({ calendar: [entry({ id: "e1" }), entry({ id: "e2" })], posts: [post()] });
    expect(screen.getByText("Total content").nextSibling).toHaveTextContent("1");
    expect(screen.getByText("Scheduled posts").nextSibling).toHaveTextContent("2");
    expect(screen.getByText("Engagement").nextSibling).toHaveTextContent("—");
    expect(screen.getByText(/Charts turn on once posts are published/)).toBeInTheDocument();
  });

  it("lists the next five calendar entries in date order", () => {
    const calendar = Array.from({ length: 7 }, (_, i) => entry({ id: `e${i}`, date: `2026-12-${String(20 - i).padStart(2, "0")}`, topic: `Topic ${i}` }));
    renderDashboard({ calendar });
    const list = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(list).toHaveLength(5);
    expect(list[0]).toContain("Topic 6");
    expect(list[4]).toContain("Topic 2");
    expect(screen.getByText("Dec 14")).toBeInTheDocument();
  });

  it("explains the empty calendar instead of showing an empty list", () => {
    renderDashboard({ calendar: [] });
    expect(screen.getByText("Nothing scheduled yet. Generate your calendar to fill this.")).toBeInTheDocument();
    render(<Dashboard name="Ann" business={business} d={data({ calendar: [], strategy: null })} go={vi.fn()} />);
    expect(screen.getByText("Nothing scheduled yet. Approve your strategy first.")).toBeInTheDocument();
  });
});
