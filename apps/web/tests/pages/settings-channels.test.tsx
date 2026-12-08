// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Channels } from "../../src/features/settings/Channels";
import { settingsApi } from "../../src/features/settings/settings.api";

const empty = { facebook: null, instagram: null };

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, "", "/settings"); });
beforeEach(() => {
  vi.spyOn(settingsApi, "integrations").mockResolvedValue(empty);
});

describe("channels card", () => {
  it("says nothing is connected and offers to connect Facebook", async () => {
    vi.spyOn(settingsApi, "startMeta").mockResolvedValue({ url: "https://facebook.example.test/dialog" });
    const u = userEvent.setup();
    render(<Channels businessId="biz-1" />);

    expect(await screen.findAllByText("Not connected")).toHaveLength(3);
    await u.click(screen.getByRole("button", { name: "Connect Facebook" }));
    expect(settingsApi.startMeta).toHaveBeenCalled();
  });

  it("shows the page and its Instagram account once connected", async () => {
    vi.spyOn(settingsApi, "integrations").mockResolvedValue({
      facebook: { pageName: "Cafe Luna", igUsername: null, connectedAt: "2026-12-07T00:00:00.000Z" },
      instagram: { pageName: "Cafe Luna", igUsername: "cafeluna", connectedAt: "2026-12-07T00:00:00.000Z" },
    });
    render(<Channels businessId="biz-1" />);

    expect(await screen.findByText("Facebook Page Cafe Luna")).toBeInTheDocument();
    expect(screen.getByText("Instagram @cafeluna")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reconnect Facebook" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reconnect through Facebook" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect Facebook page" })).toBeInTheDocument();
  });

  it("offers the pages Facebook returned and links the chosen one", async () => {
    window.history.replaceState({}, "", "/settings?meta=connected&pages=1");
    vi.spyOn(settingsApi, "pages").mockResolvedValue([
      { connectionId: "c1", pageName: "Cafe Luna", igUsername: "cafeluna", businessId: null },
      { connectionId: "c2", pageName: "Old Shop", igUsername: null, businessId: null },
    ]);
    vi.spyOn(settingsApi, "connectPage").mockResolvedValue({ pageName: "Cafe Luna", igUsername: "cafeluna", connectedAt: "2026-12-07T00:00:00.000Z" });
    const u = userEvent.setup();
    render(<Channels businessId="biz-1" />);

    expect(await screen.findByText(/Facebook approved/)).toBeInTheDocument();
    const buttons = await screen.findAllByRole("button", { name: "Use this page" });
    expect(buttons).toHaveLength(2);
    await u.click(buttons[0]!);
    expect(settingsApi.connectPage).toHaveBeenCalledWith("biz-1", "c1");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Use this page" })).not.toBeInTheDocument());
  });

  it("explains a cancelled approval", async () => {
    window.history.replaceState({}, "", "/settings?meta=denied");
    render(<Channels businessId="biz-1" />);
    expect(await screen.findByText(/approval was cancelled/)).toBeInTheDocument();
  });

  it("sends Instagram through the same Facebook approval", async () => {
    const start = vi.spyOn(settingsApi, "startMeta").mockResolvedValue({ url: "https://facebook.example.test/dialog" });
    const u = userEvent.setup();
    render(<Channels businessId="biz-1" />);
    await screen.findByText("Instagram connects through your Facebook page.");
    await u.click(screen.getByRole("button", { name: "Connect through Facebook" }));
    expect(start).toHaveBeenCalled();
  });

  it("offers LinkedIn as a row that says plainly it is not available", async () => {
    const start = vi.spyOn(settingsApi, "startMeta").mockResolvedValue({ url: "https://facebook.example.test/dialog" });
    render(<Channels businessId="biz-1" />);
    expect(await screen.findByText("LinkedIn")).toBeInTheDocument();
    expect(screen.getByText("LinkedIn is not part of publishing yet. Nothing is sent to it.")).toBeInTheDocument();
    const action = screen.getByRole("button", { name: "Not available yet" });
    expect(action).toBeDisabled();
    expect(start).not.toHaveBeenCalled();
  });
});
