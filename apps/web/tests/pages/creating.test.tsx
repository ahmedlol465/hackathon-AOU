// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Creating } from "../../src/features/planning/Creating";
import { planningApi } from "../../src/features/planning/planning.api";
import { business, data, strategy } from "../support/fixtures";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const page = (over = {}) => {
  const refresh = vi.fn(async () => undefined);
  const go = vi.fn();
  render(<Creating business={business} d={data(over)} refresh={refresh} go={go} showcaseMs={0} />);
  return { refresh, go };
};

describe("creating your experience page", () => {
  it("is locked until the interview is done", () => {
    page({ profile: null, strategy: null, calendar: [] });
    expect(screen.getByText("Your experience is locked")).toBeInTheDocument();
  });

  it("generates the strategy by itself and lands on the plan", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const { go, refresh } = page({ strategy: null, calendar: [] });

    expect(screen.getByRole("heading", { name: "Creating your experience" })).toBeInTheDocument();
    expect(screen.getByText(/Reading your brand profile/)).toBeInTheDocument();
    await waitFor(() => expect(make).toHaveBeenCalledWith("biz-1"));
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => expect(go).toHaveBeenCalledWith("plan"), { timeout: 4000 });
  });

  it("holds the creating screen for the showcase before moving on, and shows progress", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const refresh = vi.fn(async () => undefined);
    const go = vi.fn();
    render(<Creating business={business} d={data({ strategy: null, calendar: [] })} refresh={refresh} go={go} showcaseMs={600} />);

    await waitFor(() => expect(make).toHaveBeenCalledWith("biz-1"));
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(go).not.toHaveBeenCalled();
    await waitFor(() => expect(go).toHaveBeenCalledWith("plan"), { timeout: 3000 });
  });

  it("does not regenerate when a strategy already exists", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const { go } = page();
    await waitFor(() => expect(go).toHaveBeenCalledWith("plan"));
    expect(make).not.toHaveBeenCalled();
  });

  it("explains a failure and retries the strategy generation", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockRejectedValueOnce(new Error("The AI model did not answer")).mockResolvedValueOnce(strategy);
    const { go } = page({ strategy: null, calendar: [] });

    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("The AI model did not answer");
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(make).toHaveBeenCalledTimes(2), { timeout: 4000 });
    await waitFor(() => expect(go).toHaveBeenCalledWith("plan"), { timeout: 4000 });
  });

  it("lets the user move on when the strategy keeps failing", async () => {
    vi.spyOn(planningApi, "makeStrategy").mockRejectedValue(new Error("The AI model did not answer"));
    const { go } = page({ strategy: null, calendar: [] });

    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("The AI model did not answer");
    await userEvent.setup().click(screen.getByRole("button", { name: "Continue anyway" }));
    expect(go).toHaveBeenCalledWith("plan");
  });
});
