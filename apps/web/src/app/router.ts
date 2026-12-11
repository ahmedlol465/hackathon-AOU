import { useEffect, useState } from "react";
import type { Page } from "../shared/model/workspace";

/**
 * The address bar is the source of truth for where you are.
 *
 * Before this, the current page lived only in React state: a refresh dropped you back on the
 * dashboard and a link to a post opened the app's front door instead of the post. Now every
 * screen has a path - /b/<businessId>/studio, /b/<businessId>/posts/<postId> - so refresh,
 * back/forward and a pasted link all land where they should. It is deliberately a small
 * hand-rolled router: the app has seven screens and no nested layouts, so a routing library
 * would add a dependency without removing any of this code.
 */
export interface Route { page: Page; businessId: string | null; postId: string | null }

/**
 * Which door a visitor without a session gets at this address.
 *
 * The root is the public front page now, and the sign-in screen lives at /login, so a link to the
 * app and a link to the product are two different addresses. Every other path belongs to the
 * workspace: someone opening a shared link while signed out gets the sign-in screen for it, the
 * way it worked before there was a front page.
 */
export type EntryView = "landing" | "login" | "app";
export function entryView(pathname: string): EntryView {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/welcome") return "landing";
  if (path === "/login") return "login";
  return "app";
}

/** Moves the address and tells the app to re-read it; `replace` keeps a redirect out of history. */
export function goToPath(path: string, options: { replace?: boolean } = {}): void {
  const current = `${window.location.pathname}${window.location.search}`;
  if (path !== current) {
    if (options.replace) window.history.replaceState({}, "", path);
    else window.history.pushState({}, "", path);
  }
  window.dispatchEvent(new Event(NAVIGATED));
}

/** The current address, kept in step with back/forward and with `goToPath`. */
export function usePathname(): string {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener("popstate", sync);
    window.addEventListener(NAVIGATED, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(NAVIGATED, sync);
    };
  }, []);
  return path;
}

export const PAGES: Page[] = ["dashboard", "business", "creating", "plan", "studio", "media", "analytics", "settings"];
const HOME: Route = { page: "dashboard", businessId: null, postId: null };
const NAVIGATED = "aou:navigate";

const isPage = (value: string | undefined): value is Page => PAGES.some((page) => page === value);

export function parseLocation(pathname: string): Route {
  const parts = pathname.split("/").filter(Boolean);
  if (!parts.length) return HOME;
  if (parts[0] === "b" && parts[1]) {
    const [section, id] = parts.slice(2);
    if (section === "posts" && id) return { page: "studio", businessId: parts[1], postId: id };
    return { page: isPage(section) ? section : "dashboard", businessId: parts[1], postId: null };
  }
  return isPage(parts[0]) ? { page: parts[0], businessId: null, postId: null } : HOME;
}

export function routePath(route: { page: Page; businessId?: string | null; postId?: string | null }): string {
  if (route.postId && route.businessId) return `/b/${route.businessId}/posts/${route.postId}`;
  if (route.businessId) return `/b/${route.businessId}/${route.page}`;
  return `/${route.page}`;
}

/** Changes the address, then tells the app to re-read it. `replace` is for redirects that should not add history. */
export function navigate(route: { page: Page; businessId?: string | null; postId?: string | null }, options: { replace?: boolean } = {}): void {
  const path = routePath(route);
  const current = `${window.location.pathname}${window.location.search}`;
  if (path !== current) {
    if (options.replace) window.history.replaceState({}, "", path);
    else window.history.pushState({}, "", path);
  }
  window.dispatchEvent(new Event(NAVIGATED));
}

/** The route for the current address, kept in step with back/forward and with `navigate`. */
export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseLocation(window.location.pathname));
  useEffect(() => {
    const sync = () => setRoute(parseLocation(window.location.pathname));
    window.addEventListener("popstate", sync);
    window.addEventListener(NAVIGATED, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(NAVIGATED, sync);
    };
  }, []);
  return route;
}
