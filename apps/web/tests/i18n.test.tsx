// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Business } from "@aou/shared";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { AR } from "../src/shared/i18n/ar";
import { currentLanguage, detectLanguage, setLanguage, t } from "../src/shared/i18n";
import { Settings } from "../src/features/settings/Settings";
import { business } from "./support/fixtures";

vi.mock("../src/features/settings/settings.api", () => ({
  settingsApi: { integrations: vi.fn().mockResolvedValue({ instagram: null }), pages: vi.fn().mockResolvedValue([]) },
}));

const biz = { ...business, id: "biz-1", name: "Cafe Luna" } as Business;

beforeEach(() => { localStorage.clear(); setLanguage("en"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); setLanguage("en"); });

describe("Arabic UI", () => {
  it("shows English until the language is switched", () => {
    expect(t("Sign out")).toBe("Sign out");
    expect(currentLanguage()).toBe("en");
  });

  it("translates known text and leaves unknown text readable", () => {
    setLanguage("ar");
    expect(t("Sign out")).toBe("تسجيل الخروج");
    expect(t("A sentence nobody translated yet")).toBe("A sentence nobody translated yet");
  });

  it("marks the document as Arabic and right to left, and remembers the choice", () => {
    setLanguage("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(localStorage.getItem("aou_lang")).toBe("ar");
    setLanguage("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("starts in the language the person chose before, then the browser's", () => {
    localStorage.setItem("aou_lang", "ar");
    expect(detectLanguage()).toBe("ar");
    localStorage.clear();
    const spy = vi.spyOn(navigator, "language", "get").mockReturnValue("ar-EG");
    expect(detectLanguage()).toBe("ar");
    spy.mockReturnValue("en-US");
    expect(detectLanguage()).toBe("en");
  });

  it("redraws the settings screen in Arabic and back without a reload", async () => {
    render(<Settings business={biz} refresh={vi.fn()} onRedo={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    await act(async () => { setLanguage("ar"); });
    expect(screen.getByRole("button", { name: "تسجيل الخروج" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "لغة الواجهة" })).toHaveValue("ar");
    expect(document.documentElement.dir).toBe("rtl");

    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "لغة الواجهة" }), { target: { value: "en" } }); });
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("has Arabic copy for every key the app asks for", () => {
    const root = join(process.cwd(), "apps/web/src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && !full.replaceAll("\\", "/").includes("/shared/i18n/")) files.push(full);
      }
    };
    walk(root);

    const keys = new Set<string>();
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      // t(, tx( and translate( are the three ways the app asks for copy; scanning only t(
      // left every screen written with tx( unchecked.
      for (const match of source.matchAll(/\b(?:t|tx|translate)\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(match[1]!);
    }

    // A floor, not a target: it catches the walker silently finding nothing. It sits above what
    // scanning t( alone finds, so a scan that quietly narrows again fails here.
    expect(keys.size).toBeGreaterThan(400);
    expect([...keys].filter((key) => !(key in AR))).toEqual([]);
  });
});
