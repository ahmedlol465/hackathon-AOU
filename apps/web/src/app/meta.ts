import { useEffect } from "react";
import { t, useLanguage, type Language } from "../shared/i18n";
import type { EntryView } from "./router";

/**
 * What a page says about itself outside the app: the browser tab, search results, a shared link.
 *
 * Every screen used to share one title, which is what a link preview and a search result showed
 * whichever page it pointed at. The landing page and the sign-in screen get their own, in the
 * language the visitor is reading.
 */
export const SITE_ORIGIN = "https://sanad.tedora.net";

export interface PageMeta { title: string; description: string; url: string; language: Language }

const COPY: Record<Language, Record<"landing" | "login" | "app", { title: string; description: string }>> = {
  en: {
    landing: {
      title: "Sanad | Content that starts from understanding your business",
      description: "Sanad turns your business context into a strategy, a content calendar and reviewed drafts you can export and publish yourself.",
    },
    login: { title: "Sign in | Sanad", description: "Sign in to your Sanad workspace." },
    app: { title: "Sanad | Your marketing workspace", description: "Your Sanad workspace." },
  },
  ar: {
    landing: {
      title: "سند | محتوى يبدأ من فهم نشاطك",
      description: "سند بيحوّل فهم نشاطك لاستراتيجية وتقويم محتوى ومسودات بتراجعها وتصدّرها وتنشرها بنفسك.",
    },
    login: { title: "تسجيل الدخول | سند", description: "ادخل على مساحة عملك في سند." },
    app: { title: "سند | مساحة عملك", description: "مساحة عملك في سند." },
  },
};

/** The head of one address: what it is called, what it says, and where it lives. */
export function metaFor(view: EntryView, language: Language, pathname = "/"): PageMeta {
  const key = view === "landing" ? "landing" : view === "login" ? "login" : "app";
  const copy = COPY[language][key];
  const path = pathname.replace(/\/+$/, "") || "/";
  return { title: copy.title, description: copy.description, url: `${SITE_ORIGIN}${path === "/" ? "/" : path}`, language };
}

const setTag = (selector: string, attribute: "name" | "property", key: string, content: string) => {
  let tag = document.head.querySelector<HTMLMetaElement>(selector);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
};

const setLink = (rel: string, href: string) => {
  let tag = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!tag) {
    tag = document.createElement("link");
    tag.rel = rel;
    document.head.appendChild(tag);
  }
  tag.href = href;
};

/** Applies the head for the current address, and again whenever the language changes. */
export function useDocumentMeta(view: EntryView, pathname: string): void {
  const [language] = useLanguage();
  useEffect(() => {
    const meta = metaFor(view, language, pathname);
    document.title = meta.title;
    setTag('meta[name="description"]', "name", "description", meta.description);
    setTag('meta[property="og:title"]', "property", "og:title", meta.title);
    setTag('meta[property="og:description"]', "property", "og:description", meta.description);
    setTag('meta[property="og:url"]', "property", "og:url", meta.url);
    setTag('meta[property="og:type"]', "property", "og:type", "website");
    setTag('meta[property="og:site_name"]', "property", "og:site_name", "Sanad");
    setTag('meta[name="twitter:card"]', "name", "twitter:card", "summary");
    setTag('meta[name="twitter:title"]', "name", "twitter:title", meta.title);
    setTag('meta[name="twitter:description"]', "name", "twitter:description", meta.description);
    setLink("canonical", meta.url);
    document.documentElement.lang = language;
  }, [view, pathname, language]);
}

export { t };
