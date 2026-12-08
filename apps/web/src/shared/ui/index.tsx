import { useI18n } from "../i18n";
import type { ReactNode } from "react";

const PATHS: Record<string, string> = {
  logo: "M4 19V5h4l4 8 4-8h4v14M4 5l8 14 8-14",
  grid: "M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  out: "M15 4h4a1 1 0 011 1v14a1 1 0 01-1 1h-4M10 16l-4-4 4-4M6 12h10",
  arrow: "M5 12h14M13 6l6 6-6 6",
  lock: "M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  "eye-off": "M3 3l18 18M10.6 5.1A12 12 0 0112 5c6.5 0 10 7 10 7a18 18 0 01-3.1 3.8M6.1 6.1A20 20 0 002 12s3.5 7 10 7a12 12 0 005.2-1.2M9.9 9.9a3 3 0 004.2 4.2",
  dot: "M12 15a3 3 0 100-6 3 3 0 000 6z",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
  chat: "M4 5h16v11H9l-5 4V5z",
  target: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8z",
  cal: "M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 10h16M9 3v4M15 3v4",
  pen: "M4 20l4-1 11-11-3-3L5 16l-1 4z",
  home: "M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1v-9z",
  store: "M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9a3 3 0 006 0 3 3 0 006 0 3 3 0 004 0M9 20v-6h6v6",
  wand: "M4 5h16v14H4zM8 9h8M8 13h5M16 13h1",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L5 8.500 3 8l-1 3 2 1v2l-2 1 1 3 2-.5L6.500 18.500 6 20.500l3 1 1-2h2l1 2 3-1-.5-2 1.500-1.500 2 .5 1-3-2-1v-2z",
  bell: "M6 17V11a6 6 0 1112 0v6l2 2H4l2-2zM10 21h4",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5",
  bot: "M12 3v3M6 8h12a2 2 0 012 2v7a2 2 0 01-2 2H6a2 2 0 01-2-2v-7a2 2 0 012-2zM9 13v1M15 13v1M9 17h6",
  menu: "M4 6h16M4 12h16M4 18h16",
  x: "M6 6l12 12M18 6L6 18",
  image: "M4 5h16v14H4V5zM4 16l5-5 4 4 3-3 4 4M9 9.5a1 1 0 100-2 1 1 0 000 2z",
  link: "M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71",
  globe: "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18",
};

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? PATHS.logo} />
    </svg>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  const { tx } = useI18n();
  return (
    <div className="skeleton-wrap" role="status">
      <span className="sr-only">{tx("Loading...")}</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ width: `${100 - i * 12}%` }} />)}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={26} /></div>
      <h3>{title}</h3>
      {children && <div className="muted empty-body">{children}</div>}
    </div>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (<div className="page-title"><h2>{title}</h2>{sub && <p className="muted">{sub}</p>}</div>);
}

export function Soon({ children }: { children?: ReactNode }) {
  const { tx } = useI18n();
  return <span className="soon">{children ?? tx("Coming soon")}</span>;
}
