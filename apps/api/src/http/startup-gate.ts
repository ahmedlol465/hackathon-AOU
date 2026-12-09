import { createServer, type RequestListener } from "node:http";

/**
 * The port opens before the app exists.
 *
 * Hosting launchers wake a sleeping app by sending it a request and give it a few seconds to
 * listen; connecting to Postgres and running the migrations takes longer than that on a cold
 * start. This gate opens the port straight away, answers 503 "starting" while the app is being
 * composed, and hands every later request to it once it is ready.
 */
export function createStartupGate(port: number) {
  let app: RequestListener | undefined;
  let failure: string | undefined;

  const server = createServer((req, res) => {
    if (app) {
      app(req, res);
      return;
    }
    res.writeHead(503, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": "5",
    });
    res.end(JSON.stringify(failure ? { error: "startup_failed" } : { status: "starting" }));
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
    /** From now on every request goes to the real app. */
    handOver: (next: RequestListener) => { app = next; },
    /** Startup failed: keep the port answering and say so instead of dropping the connection. */
    fail: (message: string) => { failure = message; },
    failed: () => failure,
  };
}
