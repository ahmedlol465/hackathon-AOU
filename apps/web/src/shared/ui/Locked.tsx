import { useI18n } from "../i18n";
import type { BizData, Page } from "../model/workspace";
import { Empty, Icon } from "./index";

type Need = "profile" | "strategy" | "post";

const STEPS: { key: Need; page: Page; label: string; button: string }[] = [
  { key: "profile", page: "business", label: "1. Finish the interview (brand profile)", button: "Go to My Business" },
  { key: "strategy", page: "plan", label: "2. Create and approve your plan", button: "Go to Plan" },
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
  const { tx } = useI18n();
  const step = firstMissing(d, need);
  if (!step) return null;
  return (
    <Empty icon="lock" title={tx("{v0} is locked", { v0: title })}>
      <p>{tx("It needs the earlier setup steps first. Next step:")} <strong>{tx(step.label)}</strong>.</p>
      <ol className="lock-steps">
        {STEPS.map((s) => (
          <li key={s.key} className={done(d, s.key) ? "ok" : s.key === step.key ? "now" : ""}>
            <Icon name={done(d, s.key) ? "check" : "dot"} size={13} /> {tx(s.label)}
          </li>
        ))}
      </ol>
      <button onClick={() => go(step.page)}>{tx(step.button)}</button>
    </Empty>
  );
}
