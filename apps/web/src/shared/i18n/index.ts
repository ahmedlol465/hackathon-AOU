import { useSyncExternalStore } from "react";
import { ar } from "./messages";

export type Locale = "ar" | "en";
const storageKey = "mysm_language";
const listeners = new Set<() => void>();
export function getLocale(): Locale {
  try { return localStorage.getItem(storageKey) === "en" ? "en" : "ar"; } catch { return "ar"; }
}
export function initializeLocale() {
  if (typeof document === "undefined") return;
  const locale = getLocale();
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  document.title = translate("mysm | Your marketing workspace", {}, locale);
}
export function setLocale(locale: Locale) {
  try { localStorage.setItem(storageKey, locale); } catch { /* browser storage can be unavailable */ }
  initializeLocale();
  for (const listener of listeners) listener();
}
export function translate(key: string, values: Record<string, string | number> = {}, locale = getLocale()) {
  const text = locale === "ar" ? ar[key] ?? key : key;
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
}
export function useI18n() {
  const locale = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getLocale, () => "ar" as const);
  return { locale, tx: (key: string, values?: Record<string, string | number>) => translate(key, values, locale) };
}
export const dateLocale = () => getLocale() === "ar" ? "ar-EG" : "en-GB";
