// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "../../src/features/settings/Settings";
import { setUser } from "../../src/shared/auth/session";
import { business, post } from "../support/fixtures";
import { settingsApi } from "../../src/features/settings/settings.api";
import { postsApi } from "../../src/features/posts/posts.api";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); localStorage.clear(); });

describe("settings page", () => {
  it("asks before it lets anything publish without review", async () => {
    const saved = vi.spyOn(settingsApi, "setAutoPublish").mockResolvedValue({ autoPublish: true });
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({ facebook: null, instagram: null });
    const u = userEvent.setup();
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: "Publish without my review" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Off: every post waits for your approval before it goes out.")).toBeInTheDocument();
    await u.click(toggle);
    expect(saved).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Turn on automatic publishing?" })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Turn on automatic publishing" }));
    expect(saved).toHaveBeenCalledWith("biz-1", true);
    await waitFor(() => expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByText(/On: posts the AI plans are published/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("leaves it off when the owner backs out of the confirmation", async () => {
    const saved = vi.spyOn(settingsApi, "setAutoPublish");
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({ facebook: null, instagram: null });
    const u = userEvent.setup();
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    await u.click(screen.getByRole("switch", { name: "Publish without my review" }));
    await u.click(screen.getByRole("button", { name: "Keep waiting for my review" }));
    expect(saved).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("names the channels it would publish to, and says when none is connected", async () => {
    const integrations = vi.spyOn(settingsApi, "integrations");
    vi.spyOn(postsApi, "posts").mockResolvedValue([]);
    Element.prototype.scrollIntoView = vi.fn();
    integrations.mockResolvedValue({ facebook: null, instagram: null });
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(await screen.findByText(/Times are set in this device's timezone/)).toBeInTheDocument();
    expect(screen.getByText(/Your workspace country is not set/)).toBeInTheDocument();
    const card = within(screen.getByRole("heading", { name: "Automatic publishing" }).closest("section")!);
    expect(card.getAllByText("Not connected")).toHaveLength(2);
    cleanup();
    integrations.mockResolvedValue({
      facebook: { pageName: "Cafe Luna", igUsername: null, connectedAt: "2026-12-01T00:00:00.000Z" },
      instagram: { pageName: "Cafe Luna", igUsername: "cafeluna", connectedAt: "2026-12-01T00:00:00.000Z" },
    });
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect((await screen.findAllByText(/Facebook Page Cafe Luna/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Instagram @cafeluna/).length).toBeGreaterThan(0);
    expect(within(screen.getByRole("heading", { name: "Automatic publishing" }).closest("section")!).getAllByText("Connected")).toHaveLength(2);
    await userEvent.setup().click(screen.getByRole("button", { name: /Manage connections/ }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("shows a pending switch while the confirmation is open, then settles it", async () => {
    vi.spyOn(settingsApi, "setAutoPublish").mockResolvedValue({ autoPublish: true });
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({ facebook: null, instagram: null });
    vi.spyOn(postsApi, "posts").mockResolvedValue([]);
    const u = userEvent.setup();
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: "Publish without my review" });
    await u.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle.className).toContain("pending");
    await u.click(screen.getByRole("button", { name: "Turn on automatic publishing" }));
    await waitFor(() => expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByRole("switch").className).not.toContain("pending");
    expect(await screen.findByRole("status")).toHaveTextContent("Automatic publishing is on");
    vi.restoreAllMocks();
  });

  it("lists the real scheduled times, and says when nothing is scheduled", async () => {
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({ facebook: null, instagram: null });
    const posts = vi.spyOn(postsApi, "posts").mockResolvedValue([]);
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(await screen.findByText("No post is scheduled yet.")).toBeInTheDocument();
    cleanup();
    posts.mockResolvedValue([post({ id: "s1", publishAt: "2099-12-09T09:00:00.000Z", request: "Quiet hours for exams", channel: "instagram", status: "approved" })]);
    render(<Settings business={business} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(await screen.findByText(/Quiet hours for exams/)).toBeInTheDocument();
    expect(screen.getByText(/Times are set in this device's timezone/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });


  it("lets the owner set the country from the card's warning", async () => {
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({ facebook: null, instagram: null });
    vi.spyOn(postsApi, "posts").mockResolvedValue([]);
    const saved = vi.spyOn(settingsApi, "setCountry").mockResolvedValue({ country: "EG" });
    const refresh = vi.fn().mockResolvedValue(undefined);
    Element.prototype.scrollIntoView = vi.fn();
    const u = userEvent.setup();
    render(<Settings business={business} refresh={refresh} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(await screen.findByText("Your workspace country is not set.")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Set country" }));
    await u.selectOptions(screen.getByLabelText("Workspace country"), "EG");
    await u.click(screen.getByRole("button", { name: "Save country" }));
    expect(saved).toHaveBeenCalledWith("biz-1", "EG");
    expect(refresh).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("shows the business and the signed-in account, and wires both actions", async () => {
    setUser({ name: "Ann Lee", email: "ann@example.com" });
    const onRedo = vi.fn();
    const onSignOut = vi.fn();
    const u = userEvent.setup();
    render(<Settings business={{ ...business, description: "Specialty coffee" }} refresh={vi.fn()} onRedo={onRedo} onSignOut={onSignOut} />);

    expect(screen.getByText("Cafe Luna")).toBeInTheDocument();
    expect(screen.getByText("coffee")).toBeInTheDocument();
    expect(screen.getByText("Specialty coffee")).toBeInTheDocument();
    expect(screen.getByText("Ann Lee")).toBeInTheDocument();
    expect(screen.getByText("ann@example.com")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Redo brand interview" }));
    await u.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onRedo).toHaveBeenCalled();
    expect(onSignOut).toHaveBeenCalled();
  });

  it("falls back to a dash when a field is empty or the account is not cached", () => {
    render(<Settings business={{ ...business, description: "" }} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByText("Description").parentElement).toHaveTextContent("Description—");
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });
});
