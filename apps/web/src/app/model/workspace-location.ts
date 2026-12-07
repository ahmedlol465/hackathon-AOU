import type { Page } from "../../shared/model/workspace";
const pages: Page[] = ["dashboard", "business", "creating", "plan", "studio", "media", "analytics", "settings"];
export interface WorkspaceLocation { businessId: string; page: Page; postId: string | null }
const key = (account: string) => `mysm_workspace:${account.toLowerCase()}`;
export function readLocation(account?: string): WorkspaceLocation | null {
  if (!account) return null;
  try {
    const value = JSON.parse(localStorage.getItem(key(account)) ?? "null") as WorkspaceLocation | null;
    return value && typeof value.businessId === "string" && pages.includes(value.page) && (value.postId === null || typeof value.postId === "string") ? value : null;
  } catch { return null; }
}
export function saveLocation(account: string | undefined, value: WorkspaceLocation | null) {
  if (!account) return;
  try { if (value) localStorage.setItem(key(account), JSON.stringify(value)); else localStorage.removeItem(key(account)); } catch { /* optional browser persistence */ }
}
