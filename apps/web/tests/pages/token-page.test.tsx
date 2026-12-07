// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Auth } from "../../src/features/auth/Auth";
import { TokenPage } from "../../src/features/auth/TokenPage";
import { authApi } from "../../src/features/auth/auth.api";
import { ApiError } from "../../src/shared/api/http";

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); window.history.replaceState({}, "", "/"); });
beforeEach(() => localStorage.clear());

const at = (path: string) => window.history.replaceState({}, "", path);

describe("password reset link", () => {
  it("saves the new password with the token from the address bar", async () => {
    at("/reset-password?token=tok-123");
    vi.spyOn(authApi, "resetPassword").mockResolvedValue({ reset: true });
    const u = userEvent.setup();
    render(<TokenPage kind="reset" />);

    await u.type(screen.getByLabelText("New password"), "a-new-password");
    await u.type(screen.getByLabelText("Repeat it"), "a-new-password");
    await u.click(screen.getByRole("button", { name: "Save password" }));

    expect(authApi.resetPassword).toHaveBeenCalledWith("tok-123", "a-new-password");
    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
  });

  it("stops when the two passwords differ", async () => {
    at("/reset-password?token=tok-123");
    vi.spyOn(authApi, "resetPassword").mockResolvedValue({ reset: true });
    const u = userEvent.setup();
    render(<TokenPage kind="reset" />);

    await u.type(screen.getByLabelText("New password"), "a-new-password");
    await u.type(screen.getByLabelText("Repeat it"), "different-password");
    await u.click(screen.getByRole("button", { name: "Save password" }));

    expect(authApi.resetPassword).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("do not match");
  });

  it("explains an expired link instead of silently doing nothing", async () => {
    at("/reset-password?token=stale");
    vi.spyOn(authApi, "resetPassword").mockRejectedValue(new ApiError(400, "invalid_token"));
    const u = userEvent.setup();
    render(<TokenPage kind="reset" />);

    await u.type(screen.getByLabelText("New password"), "a-new-password");
    await u.type(screen.getByLabelText("Repeat it"), "a-new-password");
    await u.click(screen.getByRole("button", { name: "Save password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("invalid or has expired");
  });

  it("says so when the link has no code", () => {
    at("/reset-password");
    render(<TokenPage kind="reset" />);
    expect(screen.getByRole("heading", { name: "This link is incomplete" })).toBeInTheDocument();
  });
});

describe("email confirmation link", () => {
  it("confirms as soon as the page opens", async () => {
    at("/verify-email?token=tok-verify");
    vi.spyOn(authApi, "verifyEmail").mockResolvedValue({ verified: true, emailVerifiedAt: "2026-12-07T00:00:00.000Z" });
    render(<TokenPage kind="verify" />);

    await waitFor(() => expect(authApi.verifyEmail).toHaveBeenCalledWith("tok-verify"));
    expect(await screen.findByRole("heading", { name: "Email confirmed" })).toBeInTheDocument();
  });
});

describe("forgot password on the sign-in screen", () => {
  it("asks for a link and says the answer does not depend on the address existing", async () => {
    vi.spyOn(authApi, "forgotPassword").mockResolvedValue({ requested: true });
    const u = userEvent.setup();
    render(<Auth onDone={vi.fn()} />);

    await u.click(screen.getByRole("button", { name: "Forgot your password?" }));
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    await u.type(screen.getByLabelText("Email"), "a@b.com");
    await u.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(authApi.forgotPassword).toHaveBeenCalledWith("a@b.com");
    expect(await screen.findByRole("status")).toHaveTextContent("If that address has an account");
  });
});
