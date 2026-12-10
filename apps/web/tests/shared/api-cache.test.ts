// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetHeld, json } from "../../src/shared/api/http";

/** Counts what the app actually asks the server for. */
let calls: string[] = [];
const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

beforeEach(() => {
  calls = [];
  forgetHeld();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url.replace("/api", "")}`);
    return answer({ path: url });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("what the app keeps between screens", () => {
  it("asks once for a screen the person visits twice", async () => {
    await json("GET", "/businesses");
    await json("GET", "/businesses");
    expect(calls).toEqual(["GET /businesses"]);
  });

  it("shares one request between two screens that open at the same moment", async () => {
    await Promise.all([json("GET", "/businesses"), json("GET", "/businesses")]);
    expect(calls).toEqual(["GET /businesses"]);
  });

  it("keeps polling screens on the server", async () => {
    for (const path of ["/businesses/b1/posts", "/posts/p1/generations"]) {
      await json("GET", path);
      await json("GET", path);
    }
    expect(calls).toEqual(["GET /businesses/b1/posts", "GET /businesses/b1/posts", "GET /posts/p1/generations", "GET /posts/p1/generations"]);
  });

  it("drops what it held when the person writes", async () => {
    await json("GET", "/businesses/b1/profile");
    await json("POST", "/businesses/b1/profile", { tone: "warm" });
    await json("GET", "/businesses/b1/profile");
    expect(calls).toEqual(["GET /businesses/b1/profile", "POST /businesses/b1/profile", "GET /businesses/b1/profile"]);
  });

  it("does not reuse an answer for a caller that passed a signal", async () => {
    const controller = new AbortController();
    await json("GET", "/businesses", undefined, controller.signal);
    await json("GET", "/businesses", undefined, controller.signal);
    expect(calls).toEqual(["GET /businesses", "GET /businesses"]);
  });
});
