// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { entryView, navigate, parseLocation, routePath } from "../src/app/router";

afterEach(() => window.history.replaceState({}, "", "/"));

describe("route parsing", () => {
  it("reads the address the app writes", () => {
    expect(parseLocation("/")).toEqual({ page: "dashboard", businessId: null, postId: null });
    expect(parseLocation("/plan")).toEqual({ page: "plan", businessId: null, postId: null });
    expect(parseLocation("/b/biz-1/studio")).toEqual({ page: "studio", businessId: "biz-1", postId: null });
    expect(parseLocation("/b/biz-1/posts/post-9")).toEqual({ page: "studio", businessId: "biz-1", postId: "post-9" });
    expect(parseLocation("/b/biz-1/")).toEqual({ page: "dashboard", businessId: "biz-1", postId: null });
  });

  it("falls back to the dashboard for anything it does not know", () => {
    expect(parseLocation("/nonsense")).toEqual({ page: "dashboard", businessId: null, postId: null });
    expect(parseLocation("/b/biz-1/nonsense")).toEqual({ page: "dashboard", businessId: "biz-1", postId: null });
  });

  it("writes the same shape it reads", () => {
    for (const route of [
      { page: "media" as const },
      { page: "analytics" as const, businessId: "biz-1" },
      { page: "studio" as const, businessId: "biz-1", postId: "post-9" },
    ]) {
      const path = routePath(route);
      expect(parseLocation(path)).toMatchObject({ page: route.page, businessId: route.businessId ?? null, postId: route.postId ?? null });
    }
  });
});

describe("navigate", () => {
  it("pushes a history entry so the back button works, and can replace instead", () => {
    navigate({ page: "plan", businessId: "biz-1" });
    expect(window.location.pathname).toBe("/b/biz-1/plan");
    navigate({ page: "media", businessId: "biz-1" }, { replace: true });
    expect(window.location.pathname).toBe("/b/biz-1/media");
    window.history.back();
  });
});

describe("the door a signed-out visitor gets", () => {
  it("opens the public front page at the root", () => {
    expect(entryView("/")).toBe("landing");
    expect(entryView("/welcome")).toBe("landing");
    expect(entryView("/welcome/")).toBe("landing");
  });

  it("keeps the sign-in screen at its own address", () => {
    expect(entryView("/login")).toBe("login");
    expect(entryView("/login/")).toBe("login");
  });

  it("sends a workspace link to the sign-in screen", () => {
    for (const path of ["/dashboard", "/b/biz-1/studio", "/b/biz-1/posts/post-9", "/settings"]) {
      expect({ path, view: entryView(path) }).toEqual({ path, view: "app" });
    }
  });
});
