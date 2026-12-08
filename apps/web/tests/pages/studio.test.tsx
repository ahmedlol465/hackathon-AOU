// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Studio } from "../../src/features/posts/Studio";
import { postsApi } from "../../src/features/posts/posts.api";
import { business, data, draftStrategy, entry, post } from "../support/fixtures";

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); });

const studio = (over = {}) => {
  const refresh = vi.fn(async () => undefined);
  const go = vi.fn();
  const onOpenPost = vi.fn();
  render(<Studio business={business} d={data(over)} refresh={refresh} go={go} selectedPostId={null} onOpenPost={onOpenPost} />);
  return { refresh, go, onOpenPost };
};

describe("content studio page", () => {
  it("is locked until the strategy is approved", () => {
    const { go } = studio({ strategy: draftStrategy, calendar: [], posts: [] });
    expect(screen.getByText("Content Studio is locked")).toBeInTheDocument();
    expect(go).not.toHaveBeenCalled();
  });

  it("says when a post missed its scheduled time", () => {
    studio({ posts: [post({ missedAt: "2026-12-07T00:00:00.000Z" })] });
    expect(screen.getByText("Missed its scheduled time")).toBeInTheDocument();
  });

  it("starts a post from a planned idea and tells the API which idea it was", async () => {
    const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post());
    studio({ calendar: [entry()], posts: [] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Draft post: Meet the roaster" }));
    expect(request).toHaveBeenCalledWith("biz-1", "Meet the roaster (Beans)", { channel: "instagram", entryId: "e1" });
  });

  it("stops offering an idea once it became a post", () => {
    studio({ calendar: [entry({ usedByPostId: "post-1" })], posts: [] });
    expect(screen.queryByRole("button", { name: "Draft post: Meet the roaster" })).not.toBeInTheDocument();
  });

  const seen = { slot: { date: "2026-12-09", channel: "instagram", pillar: "Beans", topic: "Quiet hours", entryId: "e1" }, judged: 2, pending: 1, summary: "Next open day in your plan: 2026-12-09 (Wednesday), instagram, \"Quiet hours\"." };

  it("shows what the AI looked at, which day it would fill, and whether it waits", async () => {
    vi.spyOn(postsApi, "observation").mockResolvedValue(seen);
    studio({ calendar: [entry()], posts: [] });
    expect(await screen.findByText(/Next open day in your plan/)).toBeInTheDocument();
    expect(screen.getByText("2 posts judged after 24 hours")).toBeInTheDocument();
    expect(screen.getByText("Waits for your approval")).toBeInTheDocument();
  });

  it("says it publishes on its own once the owner turned that on", async () => {
    vi.spyOn(postsApi, "observation").mockResolvedValue(seen);
    const refresh = vi.fn(async () => undefined);
    const onOpenPost = vi.fn();
    render(<Studio business={{ ...business, autoPublish: true }} d={data({ calendar: [entry()], posts: [] })} refresh={refresh} go={vi.fn()} selectedPostId={null} onOpenPost={onOpenPost} />);
    expect(await screen.findByText("Publishes on its own")).toBeInTheDocument();
  });

  it("plans the next post from the observation and opens it", async () => {
    vi.spyOn(postsApi, "observation").mockResolvedValue(seen);
    const observed = vi.spyOn(postsApi, "observedPost").mockResolvedValue({ post: post({ id: "observed-1", status: "queued" }), observation: seen });
    const { onOpenPost } = studio({ calendar: [entry()], posts: [] });
    await userEvent.setup().click(await screen.findByRole("button", { name: "Plan the next post" }));
    expect(observed).toHaveBeenCalledWith("biz-1");
    expect(onOpenPost).toHaveBeenCalledWith("observed-1");
  });

  it("explains the empty studio", () => {
    studio({ posts: [], calendar: [] });
    expect(screen.getByText("No content to show")).toBeInTheDocument();
  });

  it("lists posts newest first and shows their status", () => {
    studio({ posts: [post({ id: "p1", request: "first request" }), post({ id: "p2", request: "second request", status: "approved" })], calendar: [] });
    const rows = screen.getAllByRole("row").slice(1).map((row) => row.textContent ?? "");
    expect(rows[0]).toContain("second request");
    expect(rows[1]).toContain("first request");
    expect(rows[1]).toContain("Ready for review");
  });

  it("opens the generation workspace for a chosen post", async () => {
    const { onOpenPost } = studio({ posts: [post({ id: "p7", request: "announce winter menu" })], calendar: [] });
    await userEvent.setup().click(screen.getByRole("button", { name: "announce winter menu" }));
    expect(onOpenPost).toHaveBeenCalledWith("p7");
  });

  it("turns a brief into a post and opens it", async () => {
    const created = post({ id: "p-new", request: "launch the winter menu" });
    const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(created);
    const { onOpenPost, refresh } = studio({ posts: [], calendar: [] });
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Content brief"), "launch the winter menu");
    await u.selectOptions(screen.getByLabelText("Target platform"), "instagram");
    await u.click(screen.getByRole("button", { name: /Generate content/ }));
    await waitFor(() => expect(request).toHaveBeenCalledWith("biz-1", "launch the winter menu", expect.objectContaining({ channel: "instagram" })));
    expect(onOpenPost).toHaveBeenCalledWith("p-new");
    expect(refresh).toHaveBeenCalled();
  });

  it("refuses a brief that is too short without calling the API", async () => {
    const request = vi.spyOn(postsApi, "requestPost");
    studio({ posts: [], calendar: [] });
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Content brief"), "ab");
    await u.click(screen.getByRole("button", { name: /Generate content/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Write a brief of at least 3 characters");
    expect(request).not.toHaveBeenCalled();
  });

  it("shows a readable error when the request fails and keeps the brief", async () => {
    vi.spyOn(postsApi, "requestPost").mockRejectedValue(new Error("offline"));
    studio({ posts: [], calendar: [] });
    const u = userEvent.setup();
    await u.clear(screen.getByLabelText("Content brief"));
    await u.type(screen.getByLabelText("Content brief"), "launch the winter menu");
    await u.click(screen.getByRole("button", { name: /Generate content/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Network error");
    expect(screen.getByLabelText("Content brief")).toHaveValue("launch the winter menu");
  });

  it("offers calendar ideas to start from", async () => {
    const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post({ id: "p-idea" }));
    const { onOpenPost } = studio({ posts: [], calendar: [entry({ topic: "Meet the roaster", pillar: "Beans" })] });
    await userEvent.setup().click(screen.getByRole("button", { name: /Draft post: Meet the roaster/ }));
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(onOpenPost).toHaveBeenCalledWith("p-idea");
  });
});
