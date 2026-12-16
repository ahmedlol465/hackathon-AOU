import { request as httpRequest } from "node:http";
import { describe, expect, it } from "vitest";
import { createStartupGate } from "../../src/http/startup-gate.js";

function get(port: number, path = "/"): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, path }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

/** Long enough for a request to reach the gate and be parked on it. */
const arrived = () => new Promise((resolve) => setTimeout(resolve, 50));

async function openGate(options: { readyTimeoutMs?: number } = {}) {
  const gate = createStartupGate(0, options);
  await gate.listen();
  const address = gate.server.address();
  if (!address || typeof address === "string") throw new Error("the gate did not open a port");
  return { gate, port: address.port };
}

function close(server: { close: (callback: () => void) => unknown }) {
  return new Promise<void>((resolve) => { server.close(() => resolve()); });
}

/** A sleeping app is woken by a request, so the port has to answer before the database is up. */
describe("the startup gate", () => {
  it("holds a request until the app is ready, then answers it normally", async () => {
    const { gate, port } = await openGate();
    const pending = get(port, "/");
    await arrived();

    gate.handOver((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><html><body><div id=\"root\"></div></body></html>");
    });
    const ready = await pending;
    expect(ready.status).toBe(200);
    expect(ready.body).toContain('id="root"');

    await close(gate.server);
  });

  it("hands every held request to the app once it is ready", async () => {
    const { gate, port } = await openGate();
    const pending = Promise.all([get(port, "/"), get(port, "/dashboard/123"), get(port, "/api/internal/sweep")]);
    await arrived();

    gate.handOver((req, res) => {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end(`ready ${req.url}`);
    });
    expect((await pending).map((res) => res.body)).toEqual(["ready /", "ready /dashboard/123", "ready /api/internal/sweep"]);

    await close(gate.server);
  });

  it("gives a visitor a page that reloads when the app is not ready in time", async () => {
    const { gate, port } = await openGate({ readyTimeoutMs: 40 });
    const res = await get(port, "/");
    expect(res.status).toBe(503);
    expect(res.body).toContain("Sanad is getting ready.");
    expect(res.body).toContain("http-equiv=\"refresh\"");
    expect(res.body).toContain("بنجهّز الموقع");
    expect(() => JSON.parse(res.body)).toThrow();

    await close(gate.server);
  });

  it("answers the cron with JSON, not a page, when the app is not ready in time", async () => {
    const { gate, port } = await openGate({ readyTimeoutMs: 40 });
    const res = await get(port, "/api/internal/sweep");
    expect(res.status).toBe(503);
    expect(JSON.parse(res.body)).toEqual({ status: "starting" });

    await close(gate.server);
  });

  it("reports a failed start instead of dropping the connection", async () => {
    const { gate, port } = await openGate();
    gate.fail("connect ECONNREFUSED 127.0.0.1:5432");
    expect(gate.failed()).toBe("connect ECONNREFUSED 127.0.0.1:5432");

    const res = await get(port, "/api/internal/sweep");
    expect(res.status).toBe(503);
    expect(JSON.parse(res.body)).toEqual({ error: "startup_failed" });

    const failed = await get(port, "/login");
    expect(failed.status).toBe(503);
    expect(failed.body).toContain("The site could not start.");

    await close(gate.server);
  });

  it("answers a request it was holding when the start fails", async () => {
    const { gate, port } = await openGate();
    const pending = get(port, "/");
    await arrived();

    gate.fail("connect ECONNREFUSED 127.0.0.1:5432");
    const failed = await pending;
    expect(failed.status).toBe(503);
    expect(failed.body).toContain("The site could not start.");

    await close(gate.server);
  });
});
