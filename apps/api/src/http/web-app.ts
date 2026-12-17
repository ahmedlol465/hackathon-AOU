import { readFileSync } from "node:fs";
import { join } from "node:path";
import express, { type Express } from "express";
import { aboutPageHtml, withLandingContent } from "./public-page.js";

/**
 * One origin in production: the API answers under /api, everything else is the built web app.
 *
 * Unknown paths return index.html so a client-side route survives a reload. The shell names hashed
 * assets from the current build; browsers revalidate it, and the host may keep the static
 * /index.html document for 60 seconds. Client routes are never cached. The server writes /about
 * and / directly so a stranger or crawler can read them without the bundle; see public-page.ts.
 */
/**
 * How long the host's shared cache may keep the document root. Short, because the shell names the
 * hashed assets of one build: a stale copy for a minute is harmless, for an hour it is not.
 */
const DOCUMENT_ROOT_CACHE = "public, max-age=0, s-maxage=60";

export function createWebApp(api: Express, webDirectory: string) {
  const app = express();
  app.use("/api", api);
  // An API or maintenance path that matched nothing must not fall through and be answered with the
  // app shell: a cron job pointed at the wrong URL would read that 200 as a successful sweep.
  app.use(["/api", "/internal"], (_req, res) => void res.status(404).json({ error: "not_found" }));

  // The shell is read once per process; a deploy restarts the process, so the copy never goes stale.
  let shell: string | undefined;
  const readShell = () => (shell ??= readFileSync(join(webDirectory, "index.html"), "utf8"));

  app.get(["/about", "/about/"], (_req, res) => {
    // An hour: it changes only when the build does, and a crawler may come back often.
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("html").send(aboutPageHtml());
  });
  app.get("/", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store"); // the shell names the current build's hashed assets
    try { res.type("html").send(withLandingContent(readShell())); } catch (error) { next(error); }
  });
  app.use(express.static(webDirectory, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith(".html")) {
        const documentRoot = /[\\/]index\.html$/.test(filePath);
        return void res.setHeader("Cache-Control", documentRoot ? DOCUMENT_ROOT_CACHE : "no-store");
      }
      // The build writes a content hash into the name of every asset it emits, so the bytes at one
      // of those names never change and a browser or the host's cache can keep them.
      if (/[\\/]assets[\\/]/.test(filePath)) return void res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      // Anything copied in unchanged (icons, manifest) may be replaced under the same name.
      res.setHeader("Cache-Control", "public, max-age=3600");
    },
  }));
  app.get("*", (req, res, next) => {
    // The static shell at /index.html may be shared-cached for one minute. The custom landing at
    // / above is server-rendered separately and remains no-store; client routes also stay no-store.
    const documentRoot = req.path === "/" || req.path === "/index.html";
    res.setHeader("Cache-Control", documentRoot ? DOCUMENT_ROOT_CACHE : "no-store");
    res.sendFile("index.html", { root: webDirectory }, (error) => { if (error) next(error); });
  });
  return app;
}
