import { useI18n } from "../../shared/i18n";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { Brand } from "../../shared/ui/Brand";

/**
 * The public front page.
 *
 * Warm paper, one editorial headline with the promise picked out in the accent, the product shown
 * as the interface it really is, and the dark ink kept for the closing line. Everything it says has
 * to be true today: the interview, drafting from sources the owner supplies, the strategy and
 * calendar, images, review, and exporting a post as a file. Automatic search runs only when the
 * search provider is switched on, so no card promises it. Connecting a Facebook or Instagram account is
 * built but not switched on, and results are typed in by hand, so neither is claimed as automatic.
 */
const FEATURES: { title: string; body: string }[] = [
  {
    title: "It starts with your business",
    body: "One conversation about what you sell, who you serve and how you sound becomes the profile every draft is written from.",
  },
  {
    title: "It reads what you give it",
    body: "Paste a link or a note and the draft is written from it, with the sources it used listed beside the post. Automatic search runs only when it is switched on.",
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
  { title: "Review and export", body: "Drafts arrive with the sources they used, when you supplied any. Approve the ones you like and export them ready to post." },
];

const QUEUE: { day: string; topic: string; state: string }[] = [
  { day: "01", topic: "Where the beans come from", state: "Approved" },
  { day: "02", topic: "Three roasts, one day", state: "Ready for review" },
  { day: "03", topic: "The 7pm window table", state: "Ready for review" },
  { day: "04", topic: "A calmer morning", state: "Published" },
];

export function Landing({ onStart }: { onStart: () => void }) {
  const { tx } = useI18n();
  return (
    <div className="landing">
      <header className="landing-nav">
        <Brand compact />
        <nav className="landing-nav-links" aria-label={tx("Page sections")}>
          <a href="#what">{tx("What it does")}</a>
          <a href="#how">{tx("How it works")}</a>
          <a href="#ready">{tx("What is ready today")}</a>
        </nav>
        <div className="landing-nav-actions">
          <LanguageSwitcher />
          <button className="link" onClick={onStart}>{tx("Sign in")}</button>
          <button className="accent landing-pill" onClick={onStart}>{tx("Get started")}</button>
        </div>
      </header>

      <section className="landing-hero">
        <span className="landing-badge">{tx("Built on what your business already knows")}</span>
        <h1>
          {tx("Good content starts")} <em>{tx("with understanding.")}</em>
        </h1>
        <p className="landing-sub">{tx("Turn your business context into considered content. Research, refine, then make it yours.")}</p>
        <div className="landing-actions">
          <button className="accent landing-cta" onClick={onStart}>{tx("Start with your business")}</button>
          <a className="landing-quiet" href="#how">{tx("See how it works")}</a>
        </div>
        <p className="landing-caps">{tx("You review every post · Export ready to publish · Arabic and English")}</p>

        <div className="landing-mock" aria-hidden="true">
          <div className="mock-queue">
            <div className="mock-queue-head">
              <span className="mock-title">{tx("Content queue")}</span>
              <span className="mock-week">{tx("This week")}</span>
            </div>
            {QUEUE.map((row) => (
              <div className="mock-row" key={row.day}>
                <span className="mock-day">{row.day}</span>
                <span className="mock-topic">{tx(row.topic)}</span>
                <span className={`mock-state ${row.state === "Published" ? "is-live" : row.state === "Approved" ? "is-approved" : ""}`}>{tx(row.state)}</span>
              </div>
            ))}
          </div>
          <div className="mock-chip">{tx("Strategy approved")}</div>
          <div className="mock-tile">
            <span className="mock-tile-eyebrow">{tx("The image")}</span>
            <span className="mock-tile-line" />
            <span className="mock-tile-line short" />
          </div>
        </div>
      </section>

      <section id="what" className="landing-band">
        <div className="landing-band-head">
          <h2>{tx("What it does")}</h2>
          <p className="muted">{tx("Four things, in order, from your first interview to a post you can publish.")}</p>
        </div>
        <div className="landing-features">
          {FEATURES.map((feature, index) => (
            <article className="landing-feature" key={feature.title}>
              <span className="section-number">{String(index + 1).padStart(2, "0")}</span>
              <h3>{tx(feature.title)}</h3>
              <p>{tx(feature.body)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-week">
        <div className="landing-week-copy">
          <h2>{tx("The week, handled.")}</h2>
          <p>{tx("One interview fills the calendar, and every entry says which pillar it comes from and which channel it is written for.")}</p>
        </div>
        <div className="landing-week-cards">
          <article className="landing-panel">
            <span className="mock-title">{tx("Content calendar")}</span>
            <div className="mock-calendar" aria-hidden="true">
              {Array.from({ length: 35 }, (_, index) => (
                <span key={index} className={index % 7 === 1 || index % 7 === 4 ? "on" : index === 9 || index === 23 ? "half" : ""} />
              ))}
            </div>
            <span className="mock-caption">{tx("Two posts a week, approved by you")}</span>
          </article>
          <article className="landing-panel">
            <span className="mock-title">{tx("The interview")}</span>
            <div className="mock-qa">
              <p className="mock-q">{tx("What do you sell?")}</p>
              <p className="mock-a">{tx("Single-origin coffee, roasted here every Tuesday.")}</p>
              <p className="mock-q">{tx("Who comes in?")}</p>
              <p className="mock-a">{tx("Students in the morning, tables of friends at night.")}</p>
            </div>
          </article>
        </div>
      </section>

      <section id="how" className="landing-steps-section">
        <h2>{tx("Three steps, and you are ready to post.")}</h2>
        <div className="landing-two-up">
          <article className="landing-panel">
            <span className="mock-title">{tx("The images")}</span>
            <div className="mock-swatches" aria-hidden="true">
              <span /><span /><span />
            </div>
            <span className="mock-caption">{tx("Generated from the draft, and you can ask for another.")}</span>
          </article>
          <article className="landing-panel">
            <span className="mock-title">{tx("The approval")}</span>
            <p className="mock-draft">{tx("Warm winter. Come in from the cold, the beans are already ground.")}</p>
            <div className="mock-approve">
              <button className="accent" tabIndex={-1}>{tx("Approve")}</button>
              <button className="secondary" tabIndex={-1}>{tx("Edit")}</button>
            </div>
          </article>
        </div>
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

      <section id="ready" className="landing-ready">
        <span className="eyebrow">{tx("What is ready today")}</span>
        <p>{tx("The interview, the research, the strategy and calendar, drafting, images, review, and exporting a post as a file. Connecting a Facebook or Instagram account from inside the app is built but not switched on yet, and results are entered by hand: nothing is read back from a platform.")}</p>
      </section>

      <section className="landing-closing">
        <h2>{tx("Nothing goes out that you have not read and approved.")}</h2>
        <p>{tx("The draft, the sources behind it and the image all wait for you. When you are happy, export it and post it yourself.")}</p>
        <button className="accent landing-cta" onClick={onStart}>{tx("Start now")}</button>
        <p className="landing-caps">{tx("One interview to begin · Your words stay yours · Arabic and English")}</p>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-brand">
          <Brand compact />
          <p>{tx("Sanad turns one conversation about your business into a plan, drafts and images you approve before anything leaves your hands.")}</p>
        </div>
        <div className="landing-footer-col">
          <h3>{tx("Product")}</h3>
          <a href="#what">{tx("What it does")}</a>
          <a href="#how">{tx("How it works")}</a>
          <a href="#ready">{tx("What is ready today")}</a>
          <a href="/about">{tx("What is Sanad?")}</a>
        </div>
        <div className="landing-footer-col">
          <h3>{tx("Account")}</h3>
          <button className="link" onClick={onStart}>{tx("Sign in")}</button>
          <button className="link" onClick={onStart}>{tx("Create an account")}</button>
          <LanguageSwitcher />
        </div>
        <p className="landing-copyright">{tx("© 2026 Sanad")}</p>
      </footer>
    </div>
  );
}
