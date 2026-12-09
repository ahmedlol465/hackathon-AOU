// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app/App";
import { AppShell } from "../src/app/AppShell";
import { businessApi } from "../src/features/business/business.api";
import { planningApi } from "../src/features/planning/planning.api";
import { postsApi } from "../src/features/posts/posts.api";
import { setToken, setUser } from "../src/shared/auth/session";
import { ApiError } from "../src/shared/api/http";
import { business } from "./support/fixtures";

// jsdom keeps one address for the whole file; the app now reads it to choose the landing page,
// the sign-in form or the workspace, so every test starts at the front door.
const at = (path: string) => window.history.replaceState({}, "", path);
beforeEach(() => { localStorage.clear(); at("/"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); at("/"); });

const shell = (over: Partial<Parameters<typeof AppShell>[0]> = {}) => {
  const onNavigate = vi.fn();
  const onPickBusiness = vi.fn();
  const signOut = vi.fn();
  render(<AppShell businesses={[business]} current={business} page="dashboard" user={{ name: "Ann Lee", email: "ann@example.com" }} review={0}
    onNavigate={onNavigate} onPickBusiness={onPickBusiness} signOut={signOut} {...over}><p>screen</p></AppShell>);
  return { onNavigate, onPickBusiness, signOut };
};

describe("app shell", () => {
  it("navigates with the sidebar and shows the signed-in account", async () => {
    const { onNavigate, signOut } = shell();
    expect(screen.getAllByText("Ann Lee").length).toBeGreaterThan(0);
    expect(screen.getByText("ann@example.com")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Plan/ }));
    expect(onNavigate).toHaveBeenCalledWith("plan");
    await userEvent.setup().click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
  });

  it("disables everything that needs a business first", () => {
    shell({ current: null, businesses: [] });
    expect(screen.getByRole("button", { name: /Dashboard/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /My Business/ })).toBeEnabled();
    for (const label of ["Plan", "Content Studio", "Media", "Analytics", "Settings"]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: /Content Studio/ })).toBeDisabled();
  });

  it("shows how many posts are waiting for review", () => {
    shell({ review: 3 });
    expect(screen.getByLabelText("Posts waiting for review")).toHaveTextContent("3");
  });

  it("switches business and can start a new one", async () => {
    const { onPickBusiness } = shell();
    const u = userEvent.setup();
    const [sidebarSelect] = screen.getAllByLabelText("Current business");
    await u.selectOptions(sidebarSelect!, "biz-1");
    expect(onPickBusiness).toHaveBeenCalledWith("biz-1");
    await u.selectOptions(sidebarSelect!, "__new");
    expect(onPickBusiness).toHaveBeenCalledWith("__new");
  });

  it("opens and closes the mobile drawer", async () => {
    shell();
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("navigation", { name: "Main" }).closest("aside")).toHaveClass("open");
    await u.click(screen.getAllByRole("button", { name: "Close menu" })[0]!);
    expect(screen.getByRole("navigation", { name: "Main" }).closest("aside")).not.toHaveClass("open");
  });

  it("shows the generation activity for the posts it is given", () => {
    shell({ posts: [{ id: "p1", businessId: "biz-1", request: "announce winter menu", status: "draft_ready" } as never] });
    expect(screen.getByText("Generation activity")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /announce winter menu/ })).toBeInTheDocument();
  });
});

describe("app entry", () => {
  it("shows the landing page to a visitor at the front door", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Good content starts with understanding." })).toBeInTheDocument();
  });

  it("shows the sign-in form when the visitor asks for it", () => {
    at("/signin");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome Back" })).toBeInTheDocument();
  });

  it("asks for the first business when the account has none", async () => {
    setToken("tok");
    setUser({ name: "Ann", email: "ann@example.com" });
    vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([]);
    render(<App />);
    expect(await screen.findByRole("heading", { name: "No business yet" })).toBeInTheDocument();
  });

  it("opens the only business straight into the dashboard", async () => {
    setToken("tok");
    setUser({ name: "Ann Lee", email: "ann@example.com" });
    vi.spyOn(businessApi, "listBusinesses").mockResolvedValue([business]);
    vi.spyOn(businessApi, "profile").mockResolvedValue({
      summary: "Cozy", audience: "Students", tone: ["warm"], valueProps: ["Fresh"], competitors: [], goals: ["Grow"], colors: [],
    });
    vi.spyOn(planningApi, "strategy").mockRejectedValue(new ApiError(404, "no_strategy"));
    vi.spyOn(planningApi, "calendar").mockResolvedValue([]);
    vi.spyOn(postsApi, "posts").mockResolvedValue([]);
    render(<App />);
    expect(await screen.findByRole("heading", { name: /Welcome back, Ann/ })).toBeInTheDocument();
  });

  it("signs out and forgets the session when the token is rejected", async () => {
    setToken("stale");
    setUser({ name: "Ann", email: "ann@example.com" });
    vi.spyOn(businessApi, "listBusinesses").mockRejectedValue(new ApiError(401, "unauthorized"));
    render(<App />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Good content starts with understanding." })).toBeInTheDocument());
    expect(localStorage.getItem("aou_token")).toBeNull();
  });
});
