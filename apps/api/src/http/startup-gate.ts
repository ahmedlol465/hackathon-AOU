import { createServer, type IncomingMessage, type RequestListener, type ServerResponse } from "node:http";

/**
 * The port opens before the app exists.
 *
 * Hosting launchers wake a sleeping app by sending it a request and give it a few seconds to
 * listen; connecting to Postgres and running the migrations takes longer than that on a cold
 * start. This gate opens the port straight away and holds the request until the app is composed,
 * then hands it over and the visitor gets the real page. Composing takes about a third of a second
 * once the port is open, so holding is invisible; a request that waits longer than the timeout
 * below, or arrives after a failed start, gets the "getting ready" page rather than hanging.
 */
const READY_TIMEOUT_MS = 10_000;
/** A crawler burst during a cold start must not grow an unbounded queue of held sockets. */
const MAX_HELD = 64;

/** The same ink panel and wordmark as the app, so a waking site still looks like the product. */
function shell(title: string, body: string) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="refresh" content="2" />
<title>${title}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #141310; color: #F7F5F0; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; padding: 24px; }
  main { max-width: 34rem; }
  .wordmark { font-size: 26px; font-weight: 600; letter-spacing: -.06em; margin: 0 0 28px; }
  .wordmark span { color: #FFC9B6; }
  .eyebrow { display: block; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: #FFC9B6; margin-bottom: 14px; }
  h1 { font-size: clamp(28px, 5vw, 40px); line-height: 1.15; letter-spacing: -.03em; margin: 0 0 14px; font-weight: 500; }
  p { margin: 0 0 10px; color: rgba(247,245,240,.66); font-size: 14px; line-height: 1.8; }
  .ar { direction: rtl; margin-top: 22px; padding-top: 18px; border-top: 1px solid rgba(247,245,240,.14); }
</style>
</head>
<body><main>
  <p class="wordmark" dir="ltr">Sanad<span>.</span></p>
  <span class="eyebrow">Creative Intelligence Studio</span>
  ${body}
</main></body>
</html>`;
}

const startingPage = () => shell("Sanad is getting ready", `<h1>Sanad is getting ready.</h1>
  <p>This page reloads itself in a couple of seconds.</p>
  <div class="ar" lang="ar"><h1>بنجهّز الموقع.</h1><p>الصفحة هتعيد التحميل لوحدها بعد ثانيتين.</p></div>`);

const failedPage = () => shell("The site could not start", `<h1>The site could not start.</h1>
  <p>Something went wrong while starting. Please try again in a moment.</p>
  <div class="ar" lang="ar"><h1>الموقع مقدرش يبدأ.</h1><p>حصلت مشكلة وقت التشغيل. جرّب تاني بعد شوية.</p></div>`);

const isApiPath = (url: string) => url.startsWith("/api") || url.startsWith("/internal");

/** One request parked until the app can answer it. */
type Held = { request: IncomingMessage; response: ServerResponse; timer: NodeJS.Timeout };

export function createStartupGate(port: number, options: { readyTimeoutMs?: number } = {}) {
  const readyTimeoutMs = options.readyTimeoutMs ?? READY_TIMEOUT_MS;
  let app: RequestListener | undefined;
  let failure: string | undefined;
  const held: Held[] = [];

  const drop = (entry: Held) => {
    const index = held.indexOf(entry);
    if (index >= 0) held.splice(index, 1);
    clearTimeout(entry.timer);
  };

  /** Nothing is coming: say so in the shape the caller can read. */
  const answer = (response: ServerResponse, url: string) => {
    if (response.writableEnded || response.destroyed) return;
    // A browser opening the site gets a page that reloads itself; the cron job and anything else
    // calling the API still gets JSON, which is what they parse.
    if (isApiPath(url)) {
      response.writeHead(503, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "retry-after": "5",
      });
      response.end(JSON.stringify(failure ? { error: "startup_failed" } : { status: "starting" }));
      return;
    }
    response.writeHead(503, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": failure ? "30" : "2",
    });
    response.end(failure ? failedPage() : startingPage());
  };

  const server = createServer((request, response) => {
    if (app) {
      app(request, response);
      return;
    }
    const url = request.url ?? "/";
    if (failure || held.length >= MAX_HELD) {
      answer(response, url);
      return;
    }
    const entry: Held = {
      request,
      response,
      timer: setTimeout(() => { drop(entry); answer(response, url); }, readyTimeoutMs),
    };
    entry.timer.unref();
    held.push(entry);
    // The visitor gave up while the app was still composing: nothing to answer.
    response.once("close", () => drop(entry));
  });

  return {
    server,
    /** Starts listening and resolves once the port is open. */
    listen: () => new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, () => {
        server.off("error", reject);
        resolve();
      });
    }),
    /** From now on every request goes to the real app, including the ones held while it composed. */
    handOver: (next: RequestListener) => {
      app = next;
      for (const entry of held.splice(0)) {
        clearTimeout(entry.timer);
        if (entry.response.writableEnded || entry.response.destroyed) continue;
        next(entry.request, entry.response);
      }
    },
    /** Startup failed: keep the port answering and say so instead of dropping the connection. */
    fail: (message: string) => {
      failure = message;
      for (const entry of held.splice(0)) {
        clearTimeout(entry.timer);
        answer(entry.response, entry.request.url ?? "/");
      }
    },
    failed: () => failure,
  };
}
