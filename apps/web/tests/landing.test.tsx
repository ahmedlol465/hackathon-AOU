// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Landing } from "../src/features/landing";
import { setLanguage } from "../src/shared/i18n";

const onStart = vi.fn();
beforeEach(() => { onStart.mockClear(); setLanguage("en"); window.history.replaceState({}, "", "/"); });
afterEach(() => { cleanup(); localStorage.clear(); });

it("says what the product does and offers one way in", () => {
  render(<Landing onStart={onStart} />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Good content starts with understanding.");
  expect(screen.getByRole("button", { name: "Start with your business" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "What it does" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Three steps, and you are ready to post." })).toBeInTheDocument();
});

it("asks the app to open the sign-in screen", () => {
  render(<Landing onStart={onStart} />);
  fireEvent.click(screen.getByRole("button", { name: "Start with your business" }));
  fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
  expect(onStart).toHaveBeenCalledTimes(2);
});

it("does not claim anything the product does not do yet", () => {
  render(<Landing onStart={onStart} />);
  // Meta is not configured and analytics are typed in by hand: the page says so instead of implying otherwise.
  expect(screen.getByText(/Connecting a Facebook or Instagram account from inside the app is built but not switched on yet/)).toBeInTheDocument();
  expect(screen.queryByText(/LinkedIn/i)).toBeNull();
  expect(screen.queryByText(/automatically pulls|reads your analytics/i)).toBeNull();
});

it("speaks Arabic when the interface does", () => {
  setLanguage("ar");
  render(<Landing onStart={onStart} />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("المحتوى الجيد يبدأ بالفهم.");
  expect(screen.getByRole("button", { name: "ابدأ بنشاطك" })).toBeInTheDocument();
});
