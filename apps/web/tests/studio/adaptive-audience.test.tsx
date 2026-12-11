// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AudienceLab } from "../../src/features/posts/generation/AudienceLab";
import { setLocale } from "../../src/shared/i18n";
import { run, personas } from "./fixtures";
afterEach(cleanup);
it("keeps all 100 people inspectable without rendering 100 cards on one screen", () => {
  setLocale("en");
  const panel = Array.from({ length: 100 }, (_, i) => ({ ...personas[i % 2]!, name: `Person ${i + 1}` }));
  render(<AudienceLab run={run({ audience: { createdAt: "2026-12-11T00:00:00Z", basis: "hypothesis", evidence: [], personas: panel }, agentActions: [{ round: 1, action: "accept", reason: "Ready for owner review" }] })} roundNumber={1} onRound={vi.fn()} />);
  expect(screen.getByText("Showing 1–10 of 100 people")).toBeInTheDocument();
  expect(screen.getAllByText("Person 1").length).toBe(2);
  expect(screen.queryByText("Person 11")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next people" }));
  expect(screen.getByText("Showing 11–20 of 100 people")).toBeInTheDocument();
  expect(screen.queryByText("Person 1")).not.toBeInTheDocument();
  expect(screen.getAllByText("Person 11").length).toBe(2);
});
