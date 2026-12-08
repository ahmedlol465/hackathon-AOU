// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "../../src/features/settings/Settings";
import { setUser } from "../../src/shared/auth/session";
import { business } from "../support/fixtures";
import { settingsApi } from "../../src/features/settings/settings.api";

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); localStorage.clear(); });

describe("settings page", () => {
  it("keeps automatic publishing off until the owner turns it on", async () => {
    const saved = vi.spyOn(settingsApi, "setAutoPublish").mockResolvedValue({ autoPublish: true });
    render(<Settings business={business} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    const toggle = screen.getByRole("switch");
    expect(toggle).not.toBeChecked();
    expect(screen.getByText("Every post waits for your approval")).toBeInTheDocument();
    await userEvent.setup().click(toggle);
    expect(saved).toHaveBeenCalledWith("biz-1", true);
    expect(await screen.findByText("The AI publishes the posts it plans")).toBeInTheDocument();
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
