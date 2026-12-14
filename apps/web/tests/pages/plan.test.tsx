// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Plan } from "../../src/features/planning/Plan";
import { CalendarCard, nextMonday } from "../../src/features/planning/CalendarGrid";
import { planningApi } from "../../src/features/planning/planning.api";
import { business, data, draftStrategy, entry, post, strategy } from "../support/fixtures";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const page = (over = {}) => {
  const refresh = vi.fn(async () => undefined);
  const go = vi.fn();
  render(<Plan business={business} d={data(over)} refresh={refresh} go={go} />);
  return { refresh, go };
};

describe("plan page", () => {
  it("shows how many posts each week holds, and that the pace is the plan until results exist", () => {
    page({ calendar: [entry(), entry({ id: "e2", date: "2026-12-09" })], posts: [] });
    expect(screen.getByText("2 planned")).toBeInTheDocument();
    expect(screen.getByText(/not measured results yet/)).toBeInTheDocument();
  });

  it("shows recorded results in the weekly pace", () => {
    page({ calendar: [entry()], posts: [post({ status: "published", publishedAt: "2026-12-07T09:00:00.000Z" })] });
    expect(screen.getByText("Pace follows the results you recorded.")).toBeInTheDocument();
    expect(screen.getByText("1 published")).toBeInTheDocument();
  });

  it("marks a planned idea that already became a post", () => {
    page({ calendar: [entry({ usedByPostId: "post-1" })] });
    expect(screen.getByTitle(/used in a post/)).toBeInTheDocument();
  });

  it("is locked until the brand interview is done", async () => {
    const { go } = page({ profile: null, strategy: null, calendar: [] });
    expect(screen.getByText("Your plan is locked")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Go to My Business" }));
    expect(go).toHaveBeenCalledWith("business");
  });

  it("generates the strategy from the profile", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(draftStrategy);
    const { refresh } = page({ strategy: null, calendar: [] });
    expect(screen.getByText(/The AI will propose positioning, content pillars and channels/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Generate strategy" }));
    expect(make).toHaveBeenCalledWith("biz-1");
    expect(refresh).toHaveBeenCalled();
  });

  it("approving the strategy plans the calendar in the same click", async () => {
    const approve = vi.spyOn(planningApi, "approveStrategy").mockResolvedValue(strategy);
    const plan = vi.spyOn(planningApi, "makeCalendar").mockResolvedValue([entry()]);
    const { refresh } = page({ strategy: draftStrategy, calendar: [] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Approve strategy" }));
    expect(approve).toHaveBeenCalledWith("biz-1");
    expect(plan).toHaveBeenCalledWith("biz-1", nextMonday(), 4);
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the strategy summary and its approval state", () => {
    page({ strategy: draftStrategy, calendar: [] });
    const card = screen.getByTestId("strategy");
    expect(within(card).getByText("The quiet cafe with the best beans")).toBeInTheDocument();
    expect(within(card).getByText("draft")).toBeInTheDocument();
    expect(within(card).getAllByText("Beans").length).toBeGreaterThan(0);
    expect(within(card).getByText("instagram")).toBeInTheDocument();
    expect(within(card).getByText("facebook")).toBeInTheDocument();
    expect(within(card).getByText("2")).toBeInTheDocument();
  });

  it("edits the strategy overview before the calendar is created", async () => {
    const update = vi.spyOn(planningApi, "updateStrategy").mockResolvedValue(draftStrategy);
    const { refresh } = page({ strategy: draftStrategy, calendar: [] });
    const u = userEvent.setup();
    await u.click(within(screen.getByTestId("strategy")).getByRole("button", { name: "Edit" }));
    const positioning = screen.getByLabelText("Positioning");
    await u.clear(positioning);
    await u.type(positioning, "The warmest corner in town");
    await u.click(screen.getByRole("button", { name: "Save strategy" }));
    expect(update).toHaveBeenCalledWith("biz-1", expect.objectContaining({ positioning: "The warmest corner in town" }));
    expect(refresh).toHaveBeenCalled();
  });

  it("stops offering strategy edits once it is approved", () => {
    page();
    expect(within(screen.getByTestId("strategy")).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("offers a manual calendar setup when an approved strategy has no calendar yet", async () => {
    const plan = vi.spyOn(planningApi, "makeCalendar").mockResolvedValue([entry()]);
    page({ calendar: [] });
    expect(screen.getByText(/The AI plans 4 weeks of posts from your approved strategy/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Generate calendar" }));
    expect(plan).toHaveBeenCalledWith("biz-1", nextMonday(), 4);
  });

  it("reports a calendar planning failure without losing the page", async () => {
    vi.spyOn(planningApi, "makeCalendar").mockRejectedValue(new Error("offline"));
    page({ calendar: [] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Generate calendar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    expect(screen.getByRole("button", { name: "Generate calendar" })).toBeEnabled();
  });

  it("adds content from the approved plan", async () => {
    const { go } = page({ calendar: [entry({ status: "approved" })] });
    await userEvent.setup().click(screen.getByRole("button", { name: /Add Content/ }));
    expect(go).toHaveBeenCalledWith("studio");
  });
});

describe("calendar views", () => {
  const entries = [entry({ id: "e1", date: "2026-12-07", topic: "Meet the roaster" }), entry({ id: "e2", date: "2026-12-09", topic: "Latte art", status: "approved" })];

  it("switches between month, week and list, and moves through months", async () => {
    render(<CalendarCard entries={entries} />);
    const u = userEvent.setup();

    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getByText("Meet the roaster")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("January 2027")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByText("December 2026")).toBeInTheDocument();

    await u.click(screen.getByRole("tab", { name: "Week" }));
    expect(screen.getByText("Dec 6 - Dec 12, 2026")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByText("Dec 13 - Dec 19, 2026")).toBeInTheDocument();

    await u.click(screen.getByRole("tab", { name: "List" }));
    expect(screen.getByText("All entries")).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next month" })).not.toBeInTheDocument();
  });

  it("computes the next Monday from any day", () => {
    expect(nextMonday(new Date(2026, 11, 7))).toBe("2026-12-07");  // a Monday starts today, not a week later
    expect(nextMonday(new Date(2026, 11, 9))).toBe("2026-12-14");  // Wednesday
    expect(nextMonday(new Date(2026, 11, 13))).toBe("2026-12-14"); // Sunday
    expect(nextMonday(new Date(2026, 11, 31))).toBe("2027-01-04"); // across the year
  });
});

describe("calendar actions", () => {
  const calendar = (entries = [entry()]) => {
    const refresh = vi.fn(async () => undefined);
    const go = vi.fn();
    render(<Plan business={business} d={data({ calendar: entries })} refresh={refresh} go={go} />);
    return { refresh, go };
  };

  it("has no separate all-entries table any more", () => {
    calendar();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("opens a day and edits, adds and deletes entries from it", async () => {
    const edit = vi.spyOn(planningApi, "editEntry").mockResolvedValue(entry({ topic: "Meet our head roaster" }));
    const add = vi.spyOn(planningApi, "addEntry").mockResolvedValue(entry({ id: "e9", topic: "Added by hand" }));
    const remove = vi.spyOn(planningApi, "deleteEntry").mockResolvedValue({ deleted: true });
    calendar();
    const u = userEvent.setup();

    await u.click(screen.getByRole("button", { name: /2026-12-07/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    const topic = screen.getByLabelText("Topic");
    await u.clear(topic);
    await u.type(topic, "Meet our head roaster");
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(edit).toHaveBeenCalledWith("e1", expect.objectContaining({ topic: "Meet our head roaster" }));

    await u.click(screen.getByRole("button", { name: "Add an entry to this day" }));
    await u.type(screen.getByLabelText("New topic"), "Added by hand");
    await u.click(screen.getByRole("button", { name: "Add entry" }));
    expect(add).toHaveBeenCalledWith("biz-1", expect.objectContaining({ date: "2026-12-07", topic: "Added by hand" }));

    await u.click(screen.getByRole("button", { name: "Delete" }));
    expect(remove).toHaveBeenCalledWith("e1");
  });

  it("approves the whole calendar from the calendar and hands off to the studio", async () => {
    const approve = vi.spyOn(planningApi, "approveCalendar").mockResolvedValue({ approved: 2 });
    const { go, refresh } = calendar([entry({ id: "e1" }), entry({ id: "e2" })]);
    await userEvent.setup().click(screen.getByRole("button", { name: "Approve calendar" }));
    expect(approve).toHaveBeenCalledWith("biz-1");
    expect(refresh).toHaveBeenCalled();
    expect(go).toHaveBeenCalledWith("studio");
  });

  it("replans with a different start date and length from the calendar", async () => {
    const plan = vi.spyOn(planningApi, "makeCalendar").mockResolvedValue([entry()]);
    calendar();
    const u = userEvent.setup();
    await u.click(screen.getByText("Regenerate", { selector: "summary" }));
    const start = screen.getByLabelText("Start date");
    await u.clear(start);
    await u.type(start, "2027-01-04");
    await u.selectOptions(screen.getByLabelText("Weeks"), "2");
    await u.click(screen.getByRole("button", { name: "Regenerate" }));
    await waitFor(() => expect(plan).toHaveBeenCalledWith("biz-1", "2027-01-04", 2));
  });

  it("keeps an approved calendar read-only apart from the days themselves", () => {
    calendar([entry({ status: "approved" })]);
    expect(screen.queryByRole("button", { name: "Approve calendar" })).not.toBeInTheDocument();
    expect(screen.getAllByText("approved").length).toBeGreaterThan(0);
  });
});
