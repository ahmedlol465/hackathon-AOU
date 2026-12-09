import { useI18n } from "../../shared/i18n";
import { LanguageSwitcher } from "../../shared/i18n/LanguageSwitcher";
import { Brand, BrandComposition } from "../../shared/ui/Brand";

/**
 * The front door for people who are not signed in.
 *
 * Until now `/` went straight to the sign-in card, which is a poor first answer to "what is
 * this?". This page explains the product in the version two design language and hands people
 * to the two real routes: /signup and /signin. Signed-in visitors never see it - the app sends
 * them to their workspace as before. Every screenshot on the page is the app itself, from a
 * sample workspace, and every claim maps to something the product actually does.
 */

const STEPS = [
  { n: "01", title: "Tell it once", body: "A short AI interview about what you sell, who buys it, how you sound, and what you would never say." },
  { n: "02", title: "It builds the foundation", body: "A brand profile, a marketing strategy and audience personas, all editable before anything is written." },
  { n: "03", title: "It plans, writes and publishes", body: "A content calendar, drafts with the research behind them, images in your colours, and publishing once you approve." },
];

const SHOTS = [
  { src: "/landing/studio.webp", title: "Content Studio", body: "Every draft carries the brief, the research and the audience review that shaped it." },
  { src: "/landing/plan.webp", title: "Plan", body: "The month at a glance: what goes out, where and when." },
  { src: "/landing/business.webp", title: "Brand profile", body: "What the AI learned about your business, in your words, and editable any time." },
];

const FEATURES = [
  { title: "AI interview", body: "Five minutes of questions, then a profile you can correct." },
  { title: "Brand profile and strategy", body: "Audience, tone, value proposition, goals and channels, written from your answers." },
  { title: "Audience Lab", body: "Personas review each draft before you do, and say why they scored it that way." },
  { title: "Content Studio", body: "Brief in, researched draft out: headline, body, hashtags and an image prompt." },
  { title: "Content calendar", body: "A month of posts per channel, with the publishing time you choose." },
  { title: "Media library", body: "Every image Sanad generates or you upload, in one place." },
];

export function Landing() {
  const { tx } = useI18n();
  return (
    <div className="lp">
      <header className="lp-nav">
        <a className="lp-brand" href="/" aria-label={tx("Sanad home")}><Brand /></a>
        <nav className="lp-nav-links" aria-label={tx("Sanad home")}>
          <a href="#how">{tx("How it works")}</a>
          <a href="#inside">{tx("What is inside")}</a>
          <a href="#publishing">{tx("Publishing")}</a>
        </nav>
        <div className="lp-nav-actions">
          <LanguageSwitcher />
          <a className="lp-btn lp-btn-ghost" href="/signin">{tx("Sign in")}</a>
          <a className="lp-btn" href="/signup">{tx("Create your account")}</a>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-copy">
          <span className="eyebrow">{tx("Creative Intelligence Studio")}</span>
          <h1>{tx("Good content starts with understanding.")}</h1>
          <p className="lead">{tx("Sanad interviews your business once, builds the brand profile and strategy behind it, then plans, writes and publishes your social content. You approve every post.")}</p>
          <div className="lp-actions">
            <a className="lp-btn lp-btn-lg" href="/signup">{tx("Create your account")}</a>
            <a className="lp-btn lp-btn-ghost lp-btn-lg" href="/signin">{tx("Sign in")}</a>
          </div>
          <p className="lp-micro">{tx("About five minutes to start. English and Arabic.")}</p>
        </div>
        <div className="lp-hero-panel"><BrandComposition /></div>
      </section>

      <section className="lp-section" id="how">
        <span className="eyebrow">{tx("How it works")}</span>
        <h2>{tx("Three steps, then the work carries itself.")}</h2>
        <div className="lp-steps">
          {STEPS.map((step) => (
            <article className="lp-step" key={step.n}>
              <span className="section-number">{step.n}</span>
              <h3>{tx(step.title)}</h3>
              <p>{tx(step.body)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section" id="inside">
        <span className="eyebrow">{tx("What is inside")}</span>
        <h2>{tx("Inside the studio")}</h2>
        <p className="lp-note">{tx("Screens from a sample workspace.")}</p>
        <div className="lp-shots">
          {SHOTS.map((shot, index) => (
            <figure className={`lp-shot${index === 0 ? " wide" : ""}`} key={shot.src}>
              <img src={shot.src} alt="" loading={index === 0 ? "eager" : "lazy"} width={1440} height={960} />
              <figcaption className="lp-shot-cap"><strong>{tx(shot.title)}</strong><span>{tx(shot.body)}</span></figcaption>
            </figure>
          ))}
        </div>
        <div className="lp-grid">
          {FEATURES.map((feature) => (
            <article className="lp-feature" key={feature.title}>
              <h3>{tx(feature.title)}</h3>
              <p>{tx(feature.body)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-band" id="publishing">
        <div className="lp-band-inner">
          <span className="eyebrow">{tx("Publishing")}</span>
          <h2>{tx("Publishing you stay in control of.")}</h2>
          <p>{tx("Connect a Facebook Page or an Instagram Business account and Sanad publishes on schedule, only after you approve the post. Every other channel gets an export ready to paste.")}</p>
          <p className="lp-band-note">{tx("No post leaves without your approval.")}</p>
        </div>
      </section>

      <section className="lp-final">
        <h2>{tx("Start with one honest conversation.")}</h2>
        <p>{tx("Tell Sanad about your business, and the first draft starts there.")}</p>
        <div className="lp-actions center">
          <a className="lp-btn lp-btn-lg" href="/signup">{tx("Create your account")}</a>
          <a className="lp-btn lp-btn-ghost lp-btn-lg" href="/signin">{tx("Sign in")}</a>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-foot-brand"><Brand /></div>
        <p>{tx("Your content stays yours. Every post is reviewed by you.")}</p>
        <div className="lp-foot-actions">
          <LanguageSwitcher />
          <a href="/signin">{tx("Sign in")}</a>
          <a href="/signup">{tx("Create your account")}</a>
        </div>
      </footer>
    </div>
  );
}
