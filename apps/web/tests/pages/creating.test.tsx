// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Creating } from "../../src/features/planning/Creating";
import { planningApi } from "../../src/features/planning/planning.api";
import { ApiError } from "../../src/shared/api/http";
import { business, data, strategy } from "../support/fixtures";

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const page = (over = {}, refresh = vi.fn(async () => undefined), strict = false) => {
  const go = vi.fn();
  const element = <Creating business={business} d={data(over)} refresh={refresh} go={go} />;
  return { ...render(strict ? <StrictMode>{element}</StrictMode> : element), refresh, go };
};

describe("creating your experience page", () => {
  it("is locked until the interview is done", () => {
    page({ profile: null, strategy: null, calendar: [] });
    expect(screen.getByText("Your experience is locked")).toBeInTheDocument();
  });
  it("starts the request immediately and pads only the remainder of a fast response to twenty seconds", async () => {
    let finish!: (value: typeof strategy) => void;
    const make = vi.spyOn(planningApi, "makeStrategy").mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { go, refresh } = page({ strategy: null, calendar: [] });
    await tick(); expect(make).toHaveBeenCalledWith("biz-1");
    await tick(5000); await act(async () => finish(strategy));
    expect(screen.getByRole("heading", { name: "Your strategy is ready" })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1); expect(go).not.toHaveBeenCalled();
    await tick(14999); expect(go).not.toHaveBeenCalled();
    await tick(1); expect(go).toHaveBeenCalledWith("plan");
  });
  it("adds no extra wait after an AI request already takes over twenty seconds", async () => {
    let finish!: (value: typeof strategy) => void;
    vi.spyOn(planningApi, "makeStrategy").mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { go } = page({ strategy: null }); await tick(25000);
    expect(go).not.toHaveBeenCalled(); await act(async () => finish(strategy));
    expect(go).toHaveBeenCalledTimes(1);
  });
  it("does not skip the minimum when refresh adds a strategy to the page props", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const { go, refresh, rerender } = page({ strategy: null }); await tick(1000);
    rerender(<Creating business={business} d={data()} refresh={refresh} go={go} />);
    await tick(18999); expect(go).not.toHaveBeenCalled();
    await tick(1); expect(go).toHaveBeenCalledTimes(1); expect(make).toHaveBeenCalledTimes(1);
  });
  it("does not duplicate strategy generation under StrictMode", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const { go } = page({ strategy: null }, undefined, true);
    await tick(20000); expect(make).toHaveBeenCalledTimes(1); expect(go).toHaveBeenCalledTimes(1);
  });
  it("opens an existing strategy immediately without regeneration or presentation delay", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const { go } = page(); await tick(); expect(go).toHaveBeenCalledWith("plan"); expect(make).not.toHaveBeenCalled();
  });
  it("shows errors immediately and retries a failed model request", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockRejectedValueOnce(new ApiError(502, "llm_failed")).mockResolvedValueOnce(strategy);
    const { go } = page({ strategy: null }); await tick();
    expect(screen.getByRole("alert")).toHaveTextContent("The AI model did not answer");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await tick(20000); expect(make).toHaveBeenCalledTimes(2); expect(go).toHaveBeenCalledWith("plan");
  });
  it("retries refreshing a saved strategy without calling the model again", async () => {
    const make = vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const refresh = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const { go } = page({ strategy: null }, refresh); await tick();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await tick(20000); expect(make).toHaveBeenCalledTimes(1); expect(refresh).toHaveBeenCalledTimes(2); expect(go).toHaveBeenCalledTimes(1);
  });
  it("cancels pending navigation when the user leaves", async () => {
    vi.spyOn(planningApi, "makeStrategy").mockResolvedValue(strategy);
    const { go, unmount } = page({ strategy: null }); await tick(); unmount();
    await tick(30000); expect(go).not.toHaveBeenCalled();
  });
  it("still allows opening the plan after a failed attempt", async () => {
    vi.spyOn(planningApi, "makeStrategy").mockRejectedValue(new ApiError(502, "llm_failed"));
    const { go } = page({ strategy: null }); await tick();
    fireEvent.click(screen.getByRole("button", { name: "Continue anyway" })); expect(go).toHaveBeenCalledWith("plan");
  });
});
