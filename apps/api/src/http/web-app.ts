import express, { type Express } from "express";

/**
 * One origin in production: the API answers under /api, everything else is the built web app.
 *
 * Unknown paths return index.html so a client-side route survives a reload. The shell names the
 * hashed asset files of the current build, so a browser must not keep it; the document root alone
 * may sit in the host's shared cache for a minute, which is what lets an edge answer a crawler
 * while a sleeping app is still starting. Client routes are never cached.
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
    // A bot that reads the site once should get the real landing page even when the app is being
    // woken for it, so the document root may be held by a shared cache for a minute. A minute is
    // short enough that a visitor is never far behind a deploy, and a browser still revalidates on
    // every visit, so it cannot hold a shell whose hashed assets have been replaced.
    const documentRoot = req.path === "/" || req.path === "/index.html";
    res.setHeader("Cache-Control", documentRoot ? DOCUMENT_ROOT_CACHE : "no-store");
    res.sendFile("index.html", { root: webDirectory }, (error) => { if (error) next(error); });
  });
  return app;
}
