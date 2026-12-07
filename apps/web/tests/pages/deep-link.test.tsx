// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Business } from "@aou/shared";
import { Studio } from "../../src/features/posts/Studio";
import { businessApi } from "../../src/features/business/business.api";
import { mediaApi } from "../../src/features/media/media.api";
import { setToken } from "../../src/shared/auth/session";
import { useWorkspace } from "../../src/app/model/use-workspace";
import { business, data, post } from "../support/fixtures";

vi.mock("../../src/app/model/use-business-data", () => ({ useBusinessData: () => ({ d: { posts: [] }, refresh: vi.fn() }) }));

const biz = { ...business, id: "biz-1", name: "Cafe Luna" } as Business;

beforeEach(() => {
  localStorage.clear();
  setToken("session-a");
  window.history.replaceState({}, "", "/");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); window.history.replaceState({}, "", "/"); });

describe("the address bar carries the screen", () => {
  it("opens the business and page named in the link", async () => {
    window.history.replaceState({}, "", "/b/biz-1/plan");
    vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([biz]);
    const { result } = renderHook(() => useWorkspace());

    await waitFor(() => expect(result.current.current?.id).toBe("biz-1"));
    expect(result.current.page).toBe("plan");
  });

  it("writes the business into the address when one is picked", async () => {
    vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([biz]);
    const { result } = renderHook(() => useWorkspace());
    await waitFor(() => expect(result.current.current?.id).toBe("biz-1"));

    act(() => result.current.go("analytics"));
    expect(window.location.pathname).toBe("/b/biz-1/analytics");
    expect(result.current.page).toBe("analytics");

    act(() => result.current.openPost("post-9"));
    expect(window.location.pathname).toBe("/b/biz-1/posts/post-9");
    expect(result.current.postId).toBe("post-9");
  });

  it("follows back and forward", async () => {
    window.history.replaceState({}, "", "/b/biz-1/plan");
    vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([biz]);
    const { result } = renderHook(() => useWorkspace());
    await waitFor(() => expect(result.current.page).toBe("plan"));

    act(() => result.current.go("media"));
    expect(result.current.page).toBe("media");
    act(() => { window.history.back(); });
    await waitFor(() => expect(window.location.pathname).toBe("/b/biz-1/plan"));
  });
});

describe("a link to one post", () => {
  it("opens that post's review straight away", async () => {
    vi.spyOn(mediaApi, "images").mockResolvedValue([]);
    const onOpenPost = vi.fn();
    render(<Studio business={biz} d={data({ posts: [{ ...post(), id: "post-9" }] })} refresh={vi.fn(async () => undefined)} go={vi.fn()} selectedPostId="post-9" onOpenPost={onOpenPost} />);
    expect(await screen.findByRole("button", { name: "Back to studio" })).toBeInTheDocument();
  });
});
