import express, { type Express } from "express";

/**
 * One origin in production: the API answers under /api, everything else is the built web app.
 *
 * Unknown paths return index.html so a client-side route survives a reload. The shell is never
 * cached, because it names the hashed asset files of the current build.
 */
export function createWebApp(api: Express, webDirectory: string) {
  const app = express();
  app.use("/api", api);
  // An API or maintenance path that matched nothing must not fall through and be answered with the
  // app shell: a cron job pointed at the wrong URL would read that 200 as a successful sweep.
  app.use(["/api", "/internal"], (_req, res) => void res.status(404).json({ error: "not_found" }));
  app.use(express.static(webDirectory, {
    index: false,
    setHeaders: (res, filePath) => { if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-store"); },
  }));
  app.get("*", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store"); // the shell names the current build's hashed assets
    res.sendFile("index.html", { root: webDirectory }, (error) => { if (error) next(error); });
  });
  return app;
}
