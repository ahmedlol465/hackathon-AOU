/**
 * The public pages a stranger can read without signing in.
 *
 * The app itself is a single-page React bundle: the HTML the server sends for every route is an
 * empty shell, so a crawler that does not run JavaScript sees a title and nothing else. These two
 * pages are real HTML written on the server - no bundle needed - so there is something to index,
 * something to open from a search result, and something that still reads if the bundle fails.
 *
 * Two of them:
 *   /about  - the long form: what Sanad is, who it is for, what is ready today, what it costs,
 *             and questions people actually ask. Linked from the landing page and the sign-in screen.
 *   /       - the landing keeps its React version, and the same promise is placed inside the app's
 *             mount point first, so the served HTML carries it. React replaces it when it boots.
 *
 * Everything here has to stay true. It claims the interview, research with its sources, the
 * strategy and calendar, drafts with three review rounds, images, review and export. It does not
 * claim automatic publishing: connecting a Facebook or Instagram account is built but not switched
 * on, and results are typed in by hand.
 */

export const SITE_ORIGIN = "https://sanad.tedora.net";

/** What Sanad is, in one line, in both languages. */
const LEAD = {
  ar: "سند بياخد كلامك عن نشاطك ويحوّله لمسودات محتوى تقراها وتوافق عليها، مع المصادر اللي اتبنت عليها.",
  en: "Sanad turns what you tell it about your business into content drafts you read and approve, with the sources they were built on.",
};

const FEATURES: { ar: string; en: string }[] = [
  { ar: "مقابلة قصيرة مرة واحدة عن اللي بتبيعه، ولمين، وبإيه أسلوب.", en: "One short interview about what you sell, who you serve and how you sound." },
  { ar: "كل فكرة بتيجي مع المصادر اللي اتقرأت، عشان تشوف المسودة واقفة على إيه.", en: "Every idea arrives with the sources that were read, so you can see what a draft stands on." },
  { ar: "استراتيجية وتقويم محتوى تراجعهم قبل أي كتابة.", en: "A strategy and a content calendar you review before anything is written." },
  { ar: "مسودات لكل قناة، بثلاث جولات مراجعة من جمهور افتراضي، مع صورة تقدر تجيب غيرها.", en: "Drafts per channel, with three rounds of audience review and an image you can regenerate." },
  { ar: "مفيش حاجة بتطلع من غير موافقتك. تصدّر البوست ملف وتنشره بنفسك.", en: "Nothing leaves without your approval. Export the post as a file and publish it yourself." },
  { ar: "عربي وإنجليزي، واللهجة بتتظبط على جمهورك.", en: "Arabic and English, with the dialect set for your audience." },
];

const AUDIENCE = {
  ar: "لمشاريع صغيرة ومتوسطة: مقاهي ومطاعم، متاجر، عيادات، مراكز تعليمية، مدرّبين، وأي نشاط بيكتب محتواه بنفسه ومش عنده فريق تسويق.",
  en: "For small businesses that write their own content without a marketing team: cafés and restaurants, shops, clinics, tutoring centres and independent professionals.",
};

const READY = {
  ar: "جاهز النهارده: المقابلة، والكتابة من المصادر اللي إنت بتمدّها، والاستراتيجية والتقويم، والصور، والمراجعة، وتصدير البوست كملف. البحث التلقائي بيشتغل بس لما يكون مفعّل. ربط حساب فيسبوك أو إنستجرام مبني لكنه مش متشغّل، والنتايج بتتكتب بإيدك: مفيش حاجة بتتقري من المنصات.",
  en: "Ready today: the interview, drafting from the sources you supply, the strategy and calendar, images, review and exporting a post as a file. Automatic search runs only when it is switched on. Connecting a Facebook or Instagram account is built but not switched on, and results are entered by hand: nothing is read back from a platform.",
};

const PRICE = {
  ar: "مجاني. مفيش أسعار، ومفيش خطط، ومفيش ترقية، ومفيش كارت بنك.",
  en: "Free. No prices, no plans, no upgrades, no card.",
};

const FAQ: { q: { ar: string; en: string }; a: { ar: string; en: string } }[] = [
  {
    q: { ar: "هل سند بينشر لوحده؟", en: "Does Sanad publish on its own?" },
    a: { ar: "لأ. كل بوست بيستنى موافقتك، وبعدها بتصدّره ملف وتنشره بنفسك. فيه اختيار للنشر التلقائي جوه الإعدادات لكنه مقفول افتراضيًا.", en: "No. Every post waits for your approval, then you export it and publish it yourself. There is an automatic-publishing switch in settings, off by default." },
  },
  {
    q: { ar: "هل بيكتب بالعربي؟", en: "Does it write in Arabic?" },
    a: { ar: "أيوه، عربي وإنجليزي. بتختار لغة المحتوى في المقابلة، والواجهة كمان عربي وإنجليزي.", en: "Yes, Arabic and English. You choose the content language during the interview, and the interface switches too." },
  },
  {
    q: { ar: "منين بيجيب المصادر؟", en: "Where do the sources come from?" },
    a: { ar: "من بحث محدود في نطاقات بتختارها إنت، أو من روابط وإملاءات بتضيفها بنفسك. المصادر مش متحقق منها بشكل مستقل، وبتتعرض كمان كده في الشاشة.", en: "From a search restricted to domains you choose, or from links and notes you add yourself. Sources are not independently verified, and the screen says so." },
  },
  {
    q: { ar: "إيه اللي مش موجود لسه؟", en: "What is not there yet?" },
    a: { ar: "النشر التلقائي على فيسبوك وإنستجرام مش متشغّل، والتحليلات بتيجي من أرقام بتكتبها إنت مش من المنصة، ومفيش فريق أو صلاحيات متعددة.", en: "Automatic publishing to Facebook and Instagram is not switched on, analytics come from numbers you type in rather than from the platform, and there are no teams or multi-user permissions." },
  },
  {
    q: { ar: "بياناتي بتعمل إيه؟", en: "What happens to my data?" },
    a: { ar: "بتتخزن في حسابك على سند. المحتوى اللي بتكتبه بيتبعت لمزوّد الموديل عشان يكتب المسودة، وللبحث لو فعّلته.", en: "It stays in your Sanad account. The text you write is sent to the model provider to write the draft, and to the search provider if research is switched on." },
  },
];

const INK = "#141310";
const PAPER = "#F7F5F0";
const ACCENT = "#e95129";
const SOFT = "rgba(20,19,16,.64)";

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: ${PAPER}; color: ${INK}; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "IBM Plex Sans Arabic", sans-serif; line-height: 1.75; }
.wrap { max-width: 46rem; margin: 0 auto; padding: 40px 24px 72px; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 40px; }
.wordmark { font-size: 22px; font-weight: 600; letter-spacing: -.05em; margin: 0; }
.wordmark span { color: ${ACCENT}; }
.top a { color: ${INK}; font-size: 14px; text-decoration: none; border-bottom: 1px solid rgba(20,19,16,.25); padding-bottom: 2px; }
h1 { font-size: clamp(28px, 5vw, 42px); line-height: 1.25; letter-spacing: -.02em; margin: 0 0 16px; font-weight: 600; }
h2 { font-size: clamp(20px, 3vw, 26px); line-height: 1.4; margin: 48px 0 12px; font-weight: 600; }
h3 { font-size: 16px; margin: 24px 0 6px; font-weight: 600; }
p, li { font-size: 16px; }
.lead { font-size: clamp(17px, 2.4vw, 20px); color: ${SOFT}; margin: 0 0 28px; }
ul { padding-inline-start: 20px; margin: 12px 0; }
li { margin: 8px 0; }
section[dir="rtl"] { text-align: right; }
section[dir="ltr"] { text-align: left; }
.cta { display: inline-block; margin-top: 28px; background: ${INK}; color: ${PAPER}; text-decoration: none; padding: 12px 22px; border-radius: 999px; font-size: 15px; }
.note { color: ${SOFT}; font-size: 14px; }
.faq h3 { margin-bottom: 2px; }
.faq p { margin: 0 0 18px; color: ${SOFT}; }
hr { border: 0; border-top: 1px solid rgba(20,19,16,.12); margin: 56px 0 0; }
footer { margin-top: 56px; color: ${SOFT}; font-size: 13px; display: flex; gap: 18px; flex-wrap: wrap; }
footer a { color: ${SOFT}; }
`;

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The long-form page at /about: readable with no JavaScript at all. */
export function aboutPageHtml(): string {
  const arFeatures = FEATURES.map((f) => `<li>${esc(f.ar)}</li>`).join("");
  const enFeatures = FEATURES.map((f) => `<li>${esc(f.en)}</li>`).join("");
  const arFaq = FAQ.map((item) => `<h3>${esc(item.q.ar)}</h3><p>${esc(item.a.ar)}</p>`).join("");
  const enFaq = FAQ.map((item) => `<h3>${esc(item.q.en)}</h3><p>${esc(item.a.en)}</p>`).join("");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Sanad",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: `${SITE_ORIGIN}/about`,
    inLanguage: ["ar", "en"],
    description: LEAD.en,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EGP" },
  };
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>سند | كتابة محتوى السوشيال ميديا لمشروعك بتبدأ من فهم نشاطك</title>
<meta name="description" content="${esc(LEAD.ar)} مقابلة قصيرة، بحث بمصادره، استراتيجية وتقويم، ومسودات بتوافق عليها قبل النشر. مجاني." />
<meta name="robots" content="index, follow" />
<link rel="canonical" href="${SITE_ORIGIN}/about" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Sanad" />
<meta property="og:title" content="سند | محتوى سوشيال ميديا يبدأ من فهم نشاطك" />
<meta property="og:description" content="${esc(LEAD.ar)}" />
<meta property="og:url" content="${SITE_ORIGIN}/about" />
<meta property="og:locale" content="ar_EG" />
<meta property="og:locale:alternate" content="en_US" />
<link rel="icon" href="/sanad-avatar.svg" type="image/svg+xml" />
<style>${STYLE}</style>
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body>
<main class="wrap">
  <div class="top"><p class="wordmark" dir="ltr">Sanad<span>.</span></p><a href="/login">تسجيل الدخول</a></div>

  <section dir="rtl" lang="ar">
    <h1>سند: محتوى السوشيال ميديا لمشروعك، بيبدأ من فهم نشاطك</h1>
    <p class="lead">${esc(LEAD.ar)}</p>
    <h2>بيعمل إيه؟</h2>
    <ul>${arFeatures}</ul>
    <h2>لمين؟</h2>
    <p>${esc(AUDIENCE.ar)}</p>
    <h2>إيه الجاهز النهارده فعلاً؟</h2>
    <p>${esc(READY.ar)}</p>
    <h2>بكام؟</h2>
    <p>${esc(PRICE.ar)}</p>
    <h2>أسئلة بتتكرر</h2>
    <div class="faq">${arFaq}</div>
    <a class="cta" href="/login">ابدأ مجانًا</a>
    <p class="note">محتاج حساب بالإيميل. المقابلة بتاخد دقايق، وبعدها تقدر تكتب أول بوست.</p>
  </section>

  <hr />

  <section dir="ltr" lang="en">
    <h2>What Sanad is</h2>
    <p class="lead">${esc(LEAD.en)}</p>
    <ul>${enFeatures}</ul>
    <p>${esc(AUDIENCE.en)}</p>
    <p>${esc(READY.en)}</p>
    <p>${esc(PRICE.en)}</p>
    <h2>Questions</h2>
    <div class="faq">${enFaq}</div>
    <a class="cta" href="/login">Start free</a>
  </section>

  <footer><a href="/">Sanad</a><a href="/login">Sign in</a><span>© 2026 Sanad</span></footer>
</main>
</body>
</html>`;
}

/**
 * The landing's own words, placed inside the app's mount point.
 *
 * React clears `#root` when it boots, so this is what a crawler and a visitor without JavaScript
 * read, and a visitor with JavaScript sees the real landing a moment later.
 */
export function landingContentHtml(): string {
  return `<style>.prerender{max-width:44rem;margin:0 auto;padding:40px 24px;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:${INK};background:${PAPER};line-height:1.75}.prerender .wordmark{font-size:20px;font-weight:600;letter-spacing:-.05em;margin:0 0 28px;color:${INK}}.prerender .wordmark span{color:${ACCENT}}.prerender h1{font-size:clamp(26px,5vw,40px);line-height:1.25;letter-spacing:-.02em;margin:0 0 14px;font-weight:600}.prerender h2{font-size:clamp(22px,4vw,30px);line-height:1.3;letter-spacing:-.02em;margin:0 0 14px;font-weight:600}.prerender p{color:${SOFT};font-size:17px;margin:0 0 18px}.prerender ul{padding-inline-start:20px}.prerender li{margin:8px 0;font-size:16px}.prerender a{color:${INK}}.prerender .links{display:flex;gap:18px;flex-wrap:wrap;margin-top:26px;font-size:15px}.prerender .rule{border:0;border-top:1px solid rgba(20,19,16,.12);margin:8px 0 32px}</style>
<div class="prerender" dir="rtl" lang="ar">
<p class="wordmark" dir="ltr">Sanad<span>.</span></p>
<h1>سند: محتوى السوشيال ميديا لمشروعك، بيبدأ من فهم نشاطك</h1>
<p>${esc(LEAD.ar)}</p>
<ul><li>مقابلة قصيرة مرة واحدة، وبعدها كل مسودة بتتكتب من فهم نشاطك.</li><li>كل فكرة بتيجي مع المصادر اللي اتقرأت.</li><li>استراتيجية وتقويم محتوى تراجعهم قبل أي كتابة.</li><li>مفيش حاجة بتطلع من غير موافقتك، وتصدّر البوست ملف وتنشره بنفسك.</li><li>مجاني: مفيش أسعار ولا خطط ولا ترقية.</li></ul>
<p class="links"><a href="/about">إيه هو سند بالتفصيل؟</a> <a href="/login">تسجيل الدخول</a></p>
<hr class="rule" />
</div>
<div class="prerender" dir="ltr" lang="en">
<h2>Content that starts from understanding your business</h2>
<p>${esc(LEAD.en)}</p>
<p class="links"><a href="/about">What Sanad is, in full</a> <a href="/login">Sign in</a></p>
</div>`;
}

/** Puts the landing content inside the shell's mount point; React replaces it when the app boots. */
export function withLandingContent(shell: string): string {
  const marker = '<div id="root"></div>';
  if (!shell.includes(marker)) return shell;
  return shell.replace(marker, `<div id="root">${landingContentHtml()}</div>`);
}
