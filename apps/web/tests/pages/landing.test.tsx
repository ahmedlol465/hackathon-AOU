// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../src/app/App";
import { Landing } from "../../src/features/marketing";

const at = (path: string) => window.history.replaceState({}, "", path);
beforeEach(() => { localStorage.clear(); at("/"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); at("/"); });

describe("landing page", () => {
  it("tells the story in the product's own words", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { name: "Good content starts with understanding." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Three steps, then the work carries itself." })).toBeInTheDocument();
    for (const step of ["Tell it once", "It builds the foundation", "It plans, writes and publishes"]) {
      expect(screen.getByRole("heading", { name: step })).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { name: "Publishing you stay in control of." })).toBeInTheDocument();
  });

  it("hands visitors to the two real routes and shows the app itself", () => {
    const { container } = render(<Landing />);
    const header = screen.getByRole("banner");
    expect(within(header).getAllByRole("link", { name: "Create your account" })[0]).toHaveAttribute("href", "/signup");
    expect(within(header).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin");
    // The screenshots are decorative art for the captions beside them, so they carry an empty alt.
    const shots = [...container.querySelectorAll("figure img")];
    expect(shots.map((img) => img.getAttribute("src"))).toEqual(["/landing/studio.webp", "/landing/plan.webp", "/landing/business.webp"]);
  });

  it("opens the registration form from /signup", () => {
    at("/signup");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
  });

  it("keeps the sign-in form for a deep link a visitor followed", () => {
    at("/b/biz-1/studio");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome Back" })).toBeInTheDocument();
  });
});
