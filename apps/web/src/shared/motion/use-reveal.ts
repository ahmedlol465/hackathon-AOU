import { useEffect } from "react";

/**
 * The approved direction reveals a block as it arrives: 22px up, 620ms, one shared curve,
 * a 70ms stagger between siblings. This applies that to the page's own blocks without
 * asking every feature to remember a class.
 *
 * It watches a small, fixed list of page-level selectors, marks each block once, and lets
 * the observer take over. A MutationObserver picks up the blocks a screen renders after its
 * data lands (the business list, the queue, a review), so a page that loads late still
 * arrives the same way. Reduced motion, or an environment without IntersectionObserver
 * (tests, older browsers), shows everything immediately.
 */
const SELECTORS = [
  ".page-title",
  ".section-heading",
  ".workspace-hero",
  ".workspace-heading",
  ".metric-strip",
  ".stat-grid",
  ".nextup",
  ".card",
  ".biz",
  ".biz-grid > *",
  ".dashboard-columns > *",
  ".plan-grid > *",
  ".settings-grid > *",
  ".studio-request-grid > *",
  ".generation-grid > *",
].join(",");

const prefersReduced = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useReveal(trigger: string) {
  useEffect(() => {
    if (prefersReduced() || typeof IntersectionObserver !== "function") {
      document.querySelectorAll<HTMLElement>(SELECTORS).forEach((node) => node.classList.add("reveal", "in"));
      return;
    }

    let index = 0;
    const seen = new WeakSet<HTMLElement>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -4% 0px" },
    );

    const register = (node: HTMLElement) => {
      if (seen.has(node)) return;
      seen.add(node);
      node.classList.add("reveal");
      if (!node.style.getPropertyValue("--i")) node.style.setProperty("--i", String(index % 5));
      index += 1;
      observer.observe(node);
    };

    const collect = (root: ParentNode) => {
      if (root instanceof HTMLElement && root.matches(SELECTORS)) register(root);
      root.querySelectorAll?.<HTMLElement>(SELECTORS).forEach(register);
    };

    collect(document);

    const mutations = new MutationObserver((records) => {
      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) collect(node);
        });
      });
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [trigger]);
}

/** Keeps the top bar's scrolled state in step with the page, the way the approved nav does. */
export function useScrolledTopbar() {
  useEffect(() => {
    const bar = document.querySelector(".topbar");
    if (!bar) return;
    let ticking = false;
    const sync = () => {
      bar.classList.toggle("scrolled", window.scrollY > 8);
      ticking = false;
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(sync);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    sync();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
}
