import { useI18n } from "../../shared/i18n";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { Brand, BrandComposition } from "../../shared/ui/Brand";

/**
 * The public front page.
 *
 * Everything it says has to be true of the product as it stands today: the interview, the research,
 * the strategy and calendar, the drafts and images, the review, and exporting a post as a file.
 * Connecting a Facebook or Instagram account is built but not switched on, and results are typed in
 * by hand, so neither is claimed here as something that runs by itself.
 */
const FEATURES: { title: string; body: string }[] = [
  {
    title: "It starts with your business",
    body: "One conversation about what you sell, who you serve and how you sound becomes the profile every draft is written from.",
  },
  {
    title: "It reads before it writes",
    body: "Each idea comes with the sources it read, so you can see what the draft is standing on.",
  },
  {
    title: "A plan you approve",
    body: "A strategy and a content calendar you review first, then drafts per channel, with images you can regenerate.",
  },
  {
    title: "You keep the final say",
    body: "Every post waits for your approval. Export it as a file and publish it yourself, whenever you like.",
  },
];

const STEPS: { title: string; body: string }[] = [
  { title: "Tell it about your business", body: "A short interview, once. Everything after that starts from what it learned." },
  { title: "Approve the plan", body: "Read the strategy and the calendar, change what you do not agree with, then approve." },
  { title: "Review and export", body: "Drafts arrive with their research. Approve the ones you like and export them ready to post." },
];

export function Landing({ onStart }: { onStart: () => void }) {
  const { tx } = useI18n();
  const start = onStart;
  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-hero-copy">
          <Brand />
          <span className="eyebrow">{tx("Creative Intelligence Studio")}</span>
          <h1>{tx("Good content starts with understanding.")}</h1>
          <p>{tx("Turn your business context into considered content. Research, refine, then make it yours.")}</p>
          <div className="landing-actions">
            <button className="accent" onClick={start}>{tx("Start with your business")}</button>
            <button className="secondary" onClick={start}>{tx("I already have an account")}</button>
          </div>
          <small className="landing-tag">{tx("Your business. Your voice. Your final say.")}</small>
        </div>
        <BrandComposition />
      </section>

      <section className="landing-section" aria-labelledby="landing-what">
        <h2 id="landing-what">{tx("What it does")}</h2>
        <div className="landing-grid">
          {FEATURES.map((feature, index) => (
            <article className="card landing-card" key={feature.title}>
              <span className="section-number">{String(index + 1).padStart(2, "0")}</span>
              <h3>{tx(feature.title)}</h3>
              <p className="muted">{tx(feature.body)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section" aria-labelledby="landing-how">
        <h2 id="landing-how">{tx("How it works")}</h2>
        <ol className="landing-steps">
          {STEPS.map((step, index) => (
            <li key={step.title}>
              <span className="step-marker">{index + 1}</span>
              <div>
                <h3>{tx(step.title)}</h3>
                <p className="muted">{tx(step.body)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="landing-section">
        <div className="landing-note">
          <span className="eyebrow">{tx("What is ready today")}</span>
          <p>{tx("The interview, the research, the strategy and calendar, drafting, images, review, and exporting a post as a file. Connecting a Facebook or Instagram account from inside the app is built but not switched on yet, and results are entered by hand: nothing is read back from a platform.")}</p>
        </div>
      </section>

      <footer className="landing-footer">
        <Brand compact />
        <div className="landing-footer-actions">
          <LanguageSwitcher />
          <button className="link" onClick={start}>{tx("Sign in")}</button>
          <button className="link" onClick={start}>{tx("Create an account")}</button>
        </div>
      </footer>
    </div>
  );
}
