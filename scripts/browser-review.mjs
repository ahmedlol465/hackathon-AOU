/* global document, localStorage, location, window */
import fs from "node:fs";
import process from "node:process";
import { Buffer } from "node:buffer";
import { URL } from "node:url";
import assert from "node:assert/strict";
const { fetch, WebSocket, setTimeout } = globalThis;
const web = process.env.REVIEW_WEB_URL ?? "http://127.0.0.1:5187";
const apiUrl = process.env.REVIEW_API_URL ?? "http://127.0.0.1:3027";
for (const url of [web, apiUrl]) assert(["localhost", "127.0.0.1"].includes(new URL(url).hostname), "Review mutates only an isolated local demo");
const output = "build/redesign";
fs.mkdirSync(`${output}/screenshots`, { recursive: true });
const log = message => process.stdout.write(`${message}\n`);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const tabs = await fetch("http://127.0.0.1:9247/json/list").then(response => response.json());
const socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
let serial = 0; const pending = new Map(); const browserErrors = [];
socket.addEventListener("message", event => { const message = JSON.parse(event.data); if (message.id) { const promise = pending.get(message.id); pending.delete(message.id); if (message.error) promise.reject(message.error); else promise.resolve(message.result); } else if (message.method === "Runtime.exceptionThrown") browserErrors.push(message.params.exceptionDetails.text + ": " + (message.params.exceptionDetails.exception?.description ?? "")); });
const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++serial; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const result = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
const browser = (fn, ...args) => evaluate(`(${fn.toString()})(${args.map(value => JSON.stringify(value)).join(",")})`);
const waitFor = async (expression, timeout = 15000) => { const start = Date.now(); while (!(await evaluate(expression))) { assert(Date.now() - start < timeout, `Browser wait timed out: ${expression}`); await pause(100); } };
const api = async (method, path, body, token) => { const response = await fetch(`${apiUrl}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); assert(response.ok, `${method} ${path}: ${response.status} ${response.ok ? "" : await response.text()}`); return response.headers.get("content-type")?.includes("json") ? response.json() : response.arrayBuffer(); };
await call("Page.enable"); await call("Runtime.enable");
await call("Page.navigate", { url: web }); await waitFor("!!document.querySelector('.auth-wrap,.app')");
const password = "local-demo-password-123";
let seeds = {}; const seedFile = `${output}/demo-records.json`;
if (fs.existsSync(seedFile)) { try { seeds = JSON.parse(fs.readFileSync(seedFile, "utf8")); } catch { /* seed again */ } }
const accounts = {};
for (const locale of ["en", "ar"]) {
  const f = locale === "ar" ? { name: "مريم", business: "مقهى الحي", industry: "قهوة مختصة", description: "مقهى مستقل يقدم قهوة مختصة ومساحة هادئة للطلاب والعاملين عن بعد.", answer: "قهوة مختصة وجلسات للدراسة والعمل، بصوت ودود وواضح", brief: "عرّف طلاب الجامعات بقائمة القهوة الشتوية ومساحة الدراسة", observation: "ملاحظة تجريبية يدوية: بعض الزوار يسألون عن الجلسات الهادئة للدراسة." } : { name: "Mariam", business: "Neighborhood Coffee", industry: "Specialty coffee", description: "An independent coffee shop with quiet study seating for students and local workers.", answer: "Specialty coffee, quiet seating, a warm and clear voice", brief: "Introduce our winter coffee menu and study-friendly seating", observation: "Manual demo observation: visitors ask whether there is quiet study seating." };
  let auth, record = seeds[locale];
  if (record) { try { auth = await api("POST", "/auth/login", { email: record.email, password }); await api("GET", `/businesses/${record.businessId}/posts`, null, auth.token); } catch { record = null; } }
  if (!record) {
    log(`Seeding isolated ${locale} demo through the real HTTP API`);
    const email = `review-${locale}-${Date.now()}@mysm.example`;
    auth = await api("POST", "/auth/register", { name: f.name, email, password });
    const business = await api("POST", "/businesses", { name: f.business, industry: f.industry, description: f.description, country: "EG", intake: { language: locale, offerings: f.answer } }, auth.token);
    const interview = await api("POST", `/businesses/${business.id}/interview`, {}, auth.token);
    for (let index = 0; index < 6; index++) await api("POST", `/interviews/${interview.sessionId}/answer`, { answer: f.answer }, auth.token);
    await api("POST", `/businesses/${business.id}/strategy`, {}, auth.token); await api("POST", `/businesses/${business.id}/strategy/approve`, {}, auth.token);
    const startDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    await api("POST", `/businesses/${business.id}/calendar`, { startDate, weeks: 4 }, auth.token); await api("POST", `/businesses/${business.id}/calendar/approve`, {}, auth.token);
    const post = await api("POST", `/businesses/${business.id}/posts`, { request: f.brief, channel: "instagram", evidence: [{ id: "demo-observation", url: "https://example.com/demo-notes", observedAt: new Date().toISOString(), observation: f.observation }] }, auth.token);
    record = { email, businessId: business.id, postId: post.id };
  }
  accounts[locale] = { ...record, token: auth.token, user: auth.user, fixture: f }; seeds[locale] = record;
}
fs.writeFileSync(seedFile, JSON.stringify(seeds, null, 2));

async function openPage(locale, page, postId = null) {
  const account = accounts[locale];
  await browser((account, page, postId, locale) => { localStorage.setItem("mysm_language", locale); localStorage.setItem("aou_token", account.token); localStorage.setItem("aou_user", JSON.stringify(account.user)); localStorage.setItem(`mysm_workspace:${account.user.email.toLowerCase()}`, JSON.stringify({ businessId: account.businessId, page, postId })); location.reload(); }, account, page, postId, locale);
  await pause(250); await waitFor(postId ? "!!document.querySelector('.generation-workspace')" : `!!document.querySelector('.side-item[aria-current="page"]') && !document.querySelector('.skeleton-wrap')`);
  await evaluate("document.fonts.ready");
}
async function clickText(selector, key) {
  await evaluate(`(async()=>{const {translate}=await import('/src/shared/i18n/index.ts');const text=translate(${JSON.stringify(key)});const element=[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>item.textContent.trim()===text&&!item.disabled);if(!element)throw new Error('Missing control: '+text);element.click();})()`);
  await pause(120);
}
const captures = [];
async function capture(locale, screen, width) {
  await call("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: false });
  await browser(() => window.scrollTo(0, 0)); await pause(80);
  const result = await evaluate(`(async()=>{const {ar}=await import('/src/shared/i18n/messages.ts');return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,dir:document.documentElement.dir,heading:document.querySelector('main h2,h1')?.textContent,missingArabic:document.documentElement.lang==='ar'?[...new Set([...document.querySelectorAll('h1,h2,h3,button,th,label,summary,.eyebrow,.badge')].map(node=>node.textContent.trim()).filter(text=>ar[text]&&ar[text]!==text))]:[]}})()`);
  const image = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const file = `screenshots/${locale}-${screen}-${width}.png`; fs.writeFileSync(`${output}/${file}`, Buffer.from(image.data, "base64"));
  captures.push({ locale, screen, width, file, ...result });
  assert(result.scrollWidth <= width + 1, `Page overflow: ${locale}/${screen}/${width}: ${result.scrollWidth}`);
  assert(result.dir === (locale === "ar" ? "rtl" : "ltr"));
  assert.deepEqual(result.missingArabic, [], `Untranslated Arabic UI in ${screen}`);
}

// Request through the real UI, then watch selected checkpoint snapshots while an unrelated job also runs.
await openPage("ar", "studio");
await browser(() => document.querySelector("#content-brief").focus());
await call("Input.insertText", { text: "طلب تجريبي جديد للتعريف بمساحة الدراسة والقهوة" });
await clickText('button[type="submit"]', "Generate content");
await waitFor("!!document.querySelector('.generation-workspace')");
const selectedLocation = await browser(() => JSON.parse(localStorage.getItem(`mysm_workspace:${JSON.parse(localStorage.getItem("aou_user")).email.toLowerCase()}`)));
const selectedId = selectedLocation.postId; assert(selectedId, "UI did not preserve the actual returned post ID");
const unrelated = await api("POST", `/businesses/${accounts.ar.businessId}/posts`, { request: "طلب آخر يعمل بالتوازي", channel: "facebook" }, accounts.ar.token);
assert.notEqual(selectedId, unrelated.id);
const seen = [];
for (let index = 0; index < 45; index++) {
  const [livePost, runs] = await Promise.all([api("GET", `/posts/${selectedId}`, null, accounts.ar.token), api("GET", `/posts/${selectedId}/generations`, null, accounts.ar.token)]);
  const current = runs.at(-1); const state = { next: current?.next, drafts: current?.drafts.length ?? 0, reviews: current?.rounds.map(round => round.reviews.length) ?? [], status: livePost.status };
  const fingerprint = JSON.stringify(state);
  if (fingerprint !== JSON.stringify(seen.at(-1))) { seen.push(state); log(`Live saved checkpoint: ${fingerprint}`); await capture("ar", `live-${index}`, 1440); }
  const actual = await browser(() => JSON.parse(localStorage.getItem(`mysm_workspace:${JSON.parse(localStorage.getItem("aou_user")).email.toLowerCase()}`)).postId);
  assert.equal(actual, selectedId, "Tracking switched to an unrelated post");
  if (livePost.status === "draft_ready") break;
  await pause(900);
}
assert(seen.some(state => state.reviews.some(count => count === 1)), "No partial individual-review checkpoint observed");
const complete = await api("GET", `/posts/${selectedId}/generations`, null, accounts.ar.token);
assert.deepEqual(complete.at(-1).drafts.map(draft => draft.version), [0, 1, 2, 3]);
assert.deepEqual(complete.at(-1).rounds.map(round => round.draftVersion), [0, 1, 2]);
await openPage("ar", "studio", selectedId); assert.equal(await browser(() => JSON.parse(localStorage.getItem(`mysm_workspace:${JSON.parse(localStorage.getItem("aou_user")).email.toLowerCase()}`)).postId), selectedId);
for (const locale of ["en", "ar"]) {
  const account = accounts[locale];
  for (let index = 0; index < 45; index++) { const p = await api("GET", `/posts/${account.postId}`, null, account.token); if (p.status === "draft_ready" || p.status === "approved" || p.status === "published") break; await pause(1000); }
  const images = await api("GET", `/posts/${account.postId}/images`, null, account.token);
  if (!images.length) { const image = await api("POST", `/posts/${account.postId}/images`, {}, account.token); await api("POST", `/images/${image.id}/approve`, {}, account.token); }
}
const widths = [360, 390, 768, 1024, 1440, 1920];
for (const locale of ["en", "ar"]) {
  log(`Capturing ${locale} screens at ${widths.join(", ")}px`);
  // Auth screens are rendered without a session. UI only; no production account action.
  await browser(locale => { localStorage.removeItem("aou_token"); localStorage.removeItem("aou_user"); localStorage.setItem("mysm_language", locale); location.reload(); }, locale);
  await waitFor("!!document.querySelector('.auth-wrap')"); await evaluate("document.fonts.ready");
  for (const width of widths) await capture(locale, "login", width);
  await clickText(".auth-switch button", "Don't have an account? Create an account");
  for (const width of widths) await capture(locale, "registration", width);
  for (const page of ["dashboard", "business", "plan", "studio", "media", "analytics", "settings"]) {
    await openPage(locale, page);
    if (page === "media") await pause(350);
    for (const width of widths) await capture(locale, page, width);
    if (page === "plan") { for (const view of ["Week", "List"]) { await clickText('.seg button', view); for (const width of widths) await capture(locale, `calendar-${view.toLowerCase()}`, width); } }
  }
  await openPage(locale, "studio", accounts[locale].postId);
  for (const panel of ["Human review", "Audience Lab", "Research & evidence", "Version comparison", "Generation history"]) {
    await clickText('.generation-workspace>.studio-tabs button', panel);
    const label = panel.toLowerCase().replace(/[^a-z]+/g, "-");
    for (const width of widths) await capture(locale, label, width);
    if (panel === "Audience Lab") for (const number of [1, 2, 3]) { await clickText('.audience-lab .studio-tabs button', `Round ${number}`); for (const width of widths) await capture(locale, `round-${number}`, width); }
  }
}
fs.writeFileSync(`${output}/browser-report.json`, JSON.stringify({ verifiedAt: new Date().toISOString(), services: "Local demo API, scripted bilingual model, real LangGraph/storage/API checkpoints. No live providers.", captures, observedLiveCheckpoints: seen, browserErrors }, null, 2));
log(`Saved ${captures.length} responsive screenshots and browser-report.json. Runtime errors: ${browserErrors.length}`);
socket.close();
assert.equal(browserErrors.length, 0, "Browser runtime errors occurred");
