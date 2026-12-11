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

async function openGate() {
  const gate = createStartupGate(0);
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
  it("answers 503 starting until the app is handed over, then serves it", async () => {
    const { gate, port } = await openGate();
    const starting = await get(port, "/api/internal/sweep");
    expect(starting.status).toBe(503);
    expect(JSON.parse(starting.body)).toEqual({ status: "starting" });

    gate.handOver((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    const ready = await get(port, "/api/internal/sweep");
    expect(ready.status).toBe(200);
    expect(JSON.parse(ready.body)).toEqual({ ok: true });

    await close(gate.server);
  });

  it("gives a visitor a page that reloads, not a JSON body", async () => {
    const { gate, port } = await openGate();
    const res = await get(port, "/");
    expect(res.status).toBe(503);
    expect(res.body).toContain("Sanad is getting ready.");
    expect(res.body).toContain("http-equiv=\"refresh\"");
    expect(res.body).toContain("بنجهّز الموقع");
    expect(() => JSON.parse(res.body)).toThrow();

    gate.fail("connect ECONNREFUSED 127.0.0.1:5432");
    const failed = await get(port, "/login");
    expect(failed.status).toBe(503);
    expect(failed.body).toContain("The site could not start.");

    await close(gate.server);
  });

  it("reports a failed start instead of dropping the connection", async () => {
    const { gate, port } = await openGate();
    gate.fail("connect ECONNREFUSED 127.0.0.1:5432");
    expect(gate.failed()).toBe("connect ECONNREFUSED 127.0.0.1:5432");

    const res = await get(port, "/api/internal/sweep");
    expect(res.status).toBe(503);
    expect(JSON.parse(res.body)).toEqual({ error: "startup_failed" });

    await close(gate.server);
  });
});
