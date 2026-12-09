import { useEffect, useState } from "react";
import { AR } from "./ar";

export type Language = "en" | "ar";
const STORAGE_KEY = "aou_lang";

/**
 * Translation by English source text.
 *
 * The English sentence is the key, so an untranslated screen still reads properly, and
 * switching a screen to Arabic is one dictionary entry plus one `t()` call. `{name}` style
 * placeholders are filled from the second argument.
 */
let language: Language = "en";
const listeners = new Set<() => void>();

export const currentLanguage = (): Language => language;

/** Locale tag for dates and numbers, so months and weekdays follow the chosen language. */
export const locale = (): string => (language === "ar" ? "ar-EG" : "en");

export function setLanguage(next: Language): void {
  language = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode: the session still switches */ }
  document.documentElement.lang = next;
  document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
  if (typeof document !== "undefined") document.title = t("Sanad | Your marketing workspace");
  for (const listener of listeners) listener();
}

/** Arabic when the person's browser asks for it and they have not chosen otherwise. */
export function detectLanguage(): Language {
  let stored: string | null = null;
  try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* storage blocked: fall back to the browser language */ }
  if (stored === "ar" || stored === "en") return stored;
  return navigator.language?.toLowerCase().startsWith("ar") ? "ar" : "en";
}

export function t(text: string, vars?: Record<string, string | number>): string {
  const translated = language === "ar" ? AR[text] ?? text : text;
  if (!vars) return translated;
  return translated.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
}

/** Re-renders the caller when the language changes; returns the language and a setter. */
export function useLanguage(): [Language, (next: Language) => void] {
  const [, force] = useState(0);
  useEffect(() => subscribe(() => force((count) => count + 1)), []);
  return [language, setLanguage];
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Compatibility view for the studio components, which were written against a
 * second locale module. They now read this one dictionary and this one state,
 * so there is a single source of truth for the interface language.
 */
export type Locale = Language;
export const getLocale = currentLanguage;
export const setLocale = setLanguage;
export const translate = t;
export const dateLocale = locale;
export function initializeLocale(): void { setLanguage(detectLanguage()); }
export function useI18n(): { locale: Language; tx: (text: string, vars?: Record<string, string | number>) => string } {
  const [value] = useLanguage();
  return { locale: value, tx: t };
}
