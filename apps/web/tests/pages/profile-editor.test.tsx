// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProfileEditor } from "../../src/features/business/ProfileEditor";
import { InterviewStep } from "../../src/features/business/InterviewStep";
import { businessApi } from "../../src/features/business/business.api";
import { setLanguage } from "../../src/shared/i18n";
import { business, profile } from "../support/fixtures";

beforeEach(() => setLanguage("en"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

it("saves corrected facts and line-separated lists before allowing workspace creation", async () => {
  vi.spyOn(businessApi, "profile").mockResolvedValue(profile);
  const saved = { ...profile, audience: "Office workers", tone: ["Warm", "Practical"], editedByOwner: true };
  const edit = vi.spyOn(businessApi, "editProfile").mockResolvedValue(saved);
  const refresh = vi.fn(async () => undefined), proceed = vi.fn();
  render(<InterviewStep business={business} hasProfile onChanged={refresh} onContinue={proceed} />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit details" }));
  expect(screen.queryByRole("button", { name: "Continue to marketing plan" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Audience"), { target: { value: "Office workers" } });
  fireEvent.change(screen.getByLabelText("Tone"), { target: { value: "Warm\nPractical" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByText("Changes saved. Your workspace will use these details.");
  expect(edit).toHaveBeenCalledWith(business.id, expect.objectContaining({ audience: "Office workers", tone: ["Warm", "Practical"] }));
  expect(edit.mock.calls[0]![1]).not.toHaveProperty("source");
  expect(screen.getByTestId("profile")).toHaveTextContent("Office workers");
  expect(refresh).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Continue to marketing plan" }));
  expect(proceed).toHaveBeenCalledTimes(1);
});

it("cancels edits without overwriting the saved profile", async () => {
  const cancel = vi.fn(), save = vi.spyOn(businessApi, "editProfile");
  render(<ProfileEditor businessId={business.id} profile={profile} onCancel={cancel} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Audience"), { target: { value: "Unsaved change" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(cancel).toHaveBeenCalledTimes(1); expect(save).not.toHaveBeenCalled();
  expect(profile.audience).not.toBe("Unsaved change");
});

it("preserves edits after a save failure and lets the customer retry", async () => {
  const saved = vi.fn(), edit = vi.spyOn(businessApi, "editProfile").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(profile);
  render(<ProfileEditor businessId={business.id} profile={profile} onCancel={vi.fn()} onSaved={saved} />);
  fireEvent.change(screen.getByLabelText("Audience"), { target: { value: "Office workers" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Audience")).toHaveValue("Office workers"); expect(saved).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1)); expect(edit).toHaveBeenCalledTimes(2);
});

it("does not offer profile edits once a workspace strategy exists", async () => {
  vi.spyOn(businessApi, "profile").mockResolvedValue(profile);
  render(<InterviewStep business={business} hasProfile canEdit={false} onChanged={vi.fn()} onContinue={vi.fn()} />);
  await screen.findByTestId("profile"); expect(screen.queryByRole("button", { name: "Edit details" })).not.toBeInTheDocument();
});
