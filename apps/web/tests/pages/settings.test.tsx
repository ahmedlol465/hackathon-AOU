// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "../../src/features/settings/Settings";
import { setUser } from "../../src/shared/auth/session";
import { business } from "../support/fixtures";
import { settingsApi } from "../../src/features/settings/settings.api";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); localStorage.clear(); });

describe("settings page", () => {
  it("asks before it lets anything publish without review", async () => {
    const saved = vi.spyOn(settingsApi, "setAutoPublish").mockResolvedValue({ autoPublish: true });
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({ facebook: null, instagram: null });
    const u = userEvent.setup();
    render(<Settings business={business} onRedo={vi.fn()} onSignOut={vi.fn()} />);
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
    render(<Settings business={business} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    await u.click(screen.getByRole("switch", { name: "Publish without my review" }));
    await u.click(screen.getByRole("button", { name: "Keep waiting for my review" }));
    expect(saved).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("names the channels it would publish to, and says when none is connected", async () => {
    const integrations = vi.spyOn(settingsApi, "integrations");
    integrations.mockResolvedValue({ facebook: null, instagram: null });
    render(<Settings business={business} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(await screen.findByText(/No channel connected yet/)).toBeInTheDocument();
    expect(screen.getByText(/Times are set in this device's timezone/)).toBeInTheDocument();
    expect(screen.getByText(/Your workspace country is not set/)).toBeInTheDocument();
    cleanup();
    integrations.mockResolvedValue({
      facebook: { pageName: "Cafe Luna", igUsername: null, connectedAt: "2026-12-01T00:00:00.000Z" },
      instagram: { pageName: "Cafe Luna", igUsername: "cafeluna", connectedAt: "2026-12-01T00:00:00.000Z" },
    });
    render(<Settings business={business} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(await screen.findByText(/Facebook Page Cafe Luna/)).toBeInTheDocument();
    expect(screen.getByText(/Instagram @cafeluna/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("shows the business and the signed-in account, and wires both actions", async () => {
    setUser({ name: "Ann Lee", email: "ann@example.com" });
    const onRedo = vi.fn();
    const onSignOut = vi.fn();
    const u = userEvent.setup();
    render(<Settings business={{ ...business, description: "Specialty coffee" }} onRedo={onRedo} onSignOut={onSignOut} />);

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
    render(<Settings business={{ ...business, description: "" }} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByText("Description").parentElement).toHaveTextContent("Description—");
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });
});
