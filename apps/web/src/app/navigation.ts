import type { Page } from "../shared/model/workspace";

/** `label` is the English source text; screens translate it with t(label). */
export const NAV: { key: Page; label: string; icon: string }[] = [
  { key: "dashboard", label: "Dashboard", icon: "grid" },
  { key: "business", label: "My Business", icon: "store" },
  { key: "plan", label: "Plan", icon: "cal" },
  { key: "studio", label: "Content Studio", icon: "wand" },
  { key: "media", label: "Media", icon: "image" },
  { key: "analytics", label: "Analytics", icon: "chart" },
  { key: "settings", label: "Settings", icon: "gear" },
];
