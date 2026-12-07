// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, errorMessage, json, raw } from "../../src/shared/api/http";
import { getToken, getUser, setToken, setUser } from "../../src/shared/auth/session";

beforeEach(() => localStorage.clear());
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); vi.restoreAllMocks(); });

/** Minimal stand-in for a fetch Response: the transport only reads ok/status/json. */
const reply = (status: number, body: unknown) => ({
  ok: status < 400, status, json: async () => body,
}) as unknown as Response;

const respond = (status: number, body: unknown) => {
  const spy = vi.fn<typeof fetch>(async () => reply(status, body));
  vi.stubGlobal("fetch", spy);
  return spy;
};

describe("session storage", () => {
  it("stores and clears the token and the user", () => {
    expect(getToken()).toBeNull();
    setToken("t1");
    setUser({ name: "Ann", email: "a@b.com" });
    expect(getToken()).toBe("t1");
    expect(getUser()).toEqual({ name: "Ann", email: "a@b.com" });
    setToken(null);
    setUser(null);
    expect(getToken()).toBeNull();
    expect(getUser()).toBeNull();
  });

  it("survives a corrupted cached user", () => {
    localStorage.setItem("aou_user", "{not json");
    expect(getUser()).toBeNull();
  });
});

describe("http transport", () => {
  it("calls the api path with the bearer token and the json body", async () => {
    const fetchSpy = respond(200, { ok: true });
    setToken("tok");
    const body = await json<{ ok: boolean }>("POST", "/businesses", { name: "Cafe" });
    expect(body).toEqual({ ok: true });
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("/api/businesses");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ name: "Cafe" }));
    const headers = init?.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer tok");
    expect(headers["content-type"]).toBe("application/json");
  });

  it("sends no body or content type on a plain read", async () => {
    const fetchSpy = respond(200, []);
    await raw("GET", "/businesses");
    const [, init] = fetchSpy.mock.calls[0]!;
    expect(init?.body).toBeUndefined();
    const headers = init?.headers as Record<string, string>;
    expect(headers["content-type"]).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
  });

  it("turns an error response into an ApiError with the server code", async () => {
    respond(409, { error: "strategy_not_approved" });
    await expect(json("POST", "/businesses/1/posts", { request: "hi" })).rejects.toMatchObject({ status: 409, code: "strategy_not_approved" });
  });

  it("falls back to a generic code when the body is not json", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 502, json: async () => { throw new Error("not json"); } }) as unknown as Response));
    await expect(raw("GET", "/usage")).rejects.toMatchObject({ status: 502, code: "error" });
  });
});

describe("error messages", () => {
  it("maps known server codes to plain language", () => {
    expect(errorMessage(new ApiError(401, "invalid_credentials"))).toBe("Wrong email or password.");
    expect(errorMessage(new ApiError(401, "unauthorized"))).toBe("Please sign in again.");
    expect(errorMessage(new ApiError(409, "strategy_not_approved"))).toBe("Approve the strategy first.");
    expect(errorMessage(new ApiError(409, "image_limit"))).toBe("Maximum of 5 images per post.");
  });

  it("names the code it does not know, and treats anything else as a network failure", () => {
    expect(errorMessage(new ApiError(418, "teapot"))).toBe("Something went wrong (teapot). Please try again.");
    expect(errorMessage(new Error("boom"))).toBe("Network error. Is the API running?");
  });
});
