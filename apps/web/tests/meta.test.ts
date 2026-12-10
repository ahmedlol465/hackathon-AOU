// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { metaFor, SITE_ORIGIN } from "../src/app/meta";

afterEach(() => { document.head.querySelectorAll("meta, link").forEach((tag) => tag.remove()); });

it("gives each address its own title and description", () => {
  const landing = metaFor("landing", "en");
  const login = metaFor("login", "en");
  const app = metaFor("app", "en");
  expect(new Set([landing.title, login.title, app.title]).size).toBe(3);
  expect(landing.url).toBe(`${SITE_ORIGIN}/`);
  expect(metaFor("landing", "en", "/welcome").url).toBe(`${SITE_ORIGIN}/welcome`);
});

it("says the same thing in Arabic when the visitor reads Arabic", () => {
  const arabic = metaFor("landing", "ar");
  expect(arabic.title).toContain("سند");
  expect(arabic.description).not.toMatch(/[a-z]{4}/i);
  expect(arabic.url).toBe(`${SITE_ORIGIN}/`);
});

it("describes the product as it is, not as it might be", () => {
  const { description } = metaFor("landing", "en");
  expect(description).not.toMatch(/linkedin|automatically|ai agents/i);
  expect(description).toMatch(/export and publish yourself/);
});
