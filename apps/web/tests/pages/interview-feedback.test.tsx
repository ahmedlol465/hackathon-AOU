// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BrandProfile } from "@aou/shared";
import { InterviewStep } from "../../src/features/business/InterviewStep";
import { businessApi } from "../../src/features/business/business.api";
import { setLanguage } from "../../src/shared/i18n";
import { business, profile } from "../support/fixtures";

beforeEach(() => setLanguage("en"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
function page(onChanged = vi.fn(async () => undefined), hasProfile = false) {
  const onContinue = vi.fn();
  render(<InterviewStep business={business} hasProfile={hasProfile} onChanged={onChanged} onContinue={onContinue} />);
  return { onContinue, onChanged };
}
async function answerFive() {
  await screen.findByText("Question 1");
  for (let i = 1; i <= 5; i++) {
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: `Real answer ${i}` } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText(`Question ${i + 1}`);
  }
}
function sendLast() {
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "More weekday visits" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

it("shows final processing until saved, announces completion and enables the next step after refresh", async () => {
  vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "Question 1" });
  let count = 0, finish!: (value: { done: true; profile: BrandProfile }) => void;
  vi.spyOn(businessApi, "answer").mockImplementation(async () => ++count < 6 ? { done: false, question: `Question ${count + 1}` } : new Promise(resolve => { finish = resolve; }));
  let refreshed!: () => void;
  const onChanged = vi.fn(() => new Promise<void>(resolve => { refreshed = resolve; }));
  const { onContinue } = page(onChanged);
  await answerFive(); sendLast();
  expect(await screen.findByRole("heading", { name: "Building and saving your brand profile" })).toBeInTheDocument();
  expect(screen.getByLabelText("Your answer")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Continue to marketing plan" })).not.toBeInTheDocument();
  await act(async () => finish({ done: true, profile }));
  const heading = screen.getByRole("heading", { name: "Interview complete" });
  expect(heading).toHaveFocus(); expect(screen.getByTestId("profile")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Continue to marketing plan" })).toBeDisabled();
  expect(onContinue).not.toHaveBeenCalled();
  await act(async () => refreshed());
  fireEvent.click(screen.getByRole("button", { name: "Continue to marketing plan" }));
  expect(onContinue).toHaveBeenCalledTimes(1);
});

it("retains the final answer on failure and never claims completion before the server saves", async () => {
  vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "Question 1" });
  let count = 0;
  const answer = vi.spyOn(businessApi, "answer").mockImplementation(async () => { if (++count < 6) return { done: false, question: `Question ${count + 1}` }; throw new Error("offline"); });
  page(); await answerFive(); sendLast();
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByLabelText("Your answer")).toHaveValue("More weekday visits");
  expect(screen.queryByText("Interview complete")).not.toBeInTheDocument();
  answer.mockResolvedValue({ done: true, profile });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Interview complete")).toBeInTheDocument();
  expect(answer).toHaveBeenCalledTimes(7);
});

it("keeps the saved profile when refreshing fails and retries without submitting the answer twice", async () => {
  vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "Question 1" });
  const answer = vi.spyOn(businessApi, "answer").mockResolvedValue({ done: true, profile });
  const refresh = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const { onContinue } = page(refresh);
  await screen.findByText("Question 1"); sendLast();
  expect(await screen.findByRole("alert")).toHaveTextContent("Your profile is saved");
  expect(screen.getByTestId("profile")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Continue to marketing plan" }));
  await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
  expect(refresh).toHaveBeenCalledTimes(2); expect(answer).toHaveBeenCalledTimes(1);
});

it("labels guided questions and completion without claiming an AI analysis", async () => {
  vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "Question 1", mode: "guided" });
  vi.spyOn(businessApi, "answer").mockResolvedValue({ done: true, profile: { ...profile, source: "guided" }, mode: "guided" });
  page(); await screen.findByRole("heading", { name: "Guided interview" });
  expect(screen.getByText(/No sample answers will be added/)).toBeInTheDocument();
  sendLast();
  expect(await screen.findByText("Your answers and guided profile have been saved. Review the details below before continuing.")).toBeInTheDocument();
  expect(screen.queryByText("Your brand profile has been created and saved. Review it below, then continue to your marketing plan.")).not.toBeInTheDocument();
});

it("shows an explicit first-question loading state", async () => {
  vi.spyOn(businessApi, "startInterview").mockImplementation(() => new Promise(() => undefined));
  page();
  expect(await screen.findByRole("heading", { name: "Starting your interview" })).toBeInTheDocument();
});

it("retries loading an existing profile instead of starting a duplicate interview", async () => {
  const start = vi.spyOn(businessApi, "startInterview");
  const load = vi.spyOn(businessApi, "profile").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(profile);
  page(undefined, true);
  expect(await screen.findByRole("alert")).toHaveTextContent("without starting a new interview");
  fireEvent.click(screen.getByRole("button", { name: "Retry loading" }));
  expect(await screen.findByTestId("profile")).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2); expect(start).not.toHaveBeenCalled();
});
