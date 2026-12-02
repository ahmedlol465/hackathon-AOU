import type { BizData, Page } from "../data";
import { Empty, Icon } from "../ui";

type Need = "profile" | "strategy" | "post";

const STEPS: { key: Need; page: Page; label: string; button: string }[] = [
  { key: "profile", page: "business", label: "1. Finish the interview (brand profile)", button: "Go to My Business" },
  { key: "strategy", page: "strategy", label: "2. Generate and approve the strategy", button: "Go to Strategy" },
];

const done = (d: BizData, k: Need) => (k === "profile" ? !!d.profile : k === "strategy" ? d.strategy?.status === "approved" : d.posts.length > 0);

/** The first unmet setup step before `need`, or null when the page is unlocked. */
export function firstMissing(d: BizData, need: Need) {
  for (const s of STEPS) {
    if (!done(d, s.key)) return s;
    if (s.key === need) break;
  }
  return null;
}

/** Explains why a page is locked and offers a button to the step that unlocks it. */
export function Locked({ d, need, title, go }: { d: BizData; need: Need; title: string; go: (p: Page) => void }) {
  const step = firstMissing(d, need);
  if (!step) return null;
  return (
    <Empty icon="lock" title={`${title} is locked`}>
      <p>It needs the earlier setup steps first. Next step: <strong>{step.label.slice(3)}</strong>.</p>
      <ol className="lock-steps">
        {STEPS.map((s) => (
          <li key={s.key} className={done(d, s.key) ? "ok" : s.key === step.key ? "now" : ""}>
            <Icon name={done(d, s.key) ? "check" : "dot"} size={13} /> {s.label}
          </li>
        ))}
      </ol>
      <button onClick={() => go(step.page)}>{step.button}</button>
    </Empty>
  );
}
