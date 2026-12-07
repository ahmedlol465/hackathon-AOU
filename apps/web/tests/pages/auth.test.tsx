// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Auth } from "../../src/features/auth/Auth";
import { authApi } from "../../src/features/auth/auth.api";
import { ApiError } from "../../src/shared/api/http";
import { getToken, getUser } from "../../src/shared/auth/session";

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
beforeEach(() => localStorage.clear());

describe("auth screen", () => {
  it("signs in and stores the session", async () => {
    const onDone = vi.fn();
    vi.spyOn(authApi, "login").mockResolvedValue({ token: "tok-1", user: { id: "u1", email: "a@b.com", name: "Ann" } });
    const u = userEvent.setup();
    render(<Auth onDone={onDone} />);

    expect(screen.getByRole("heading", { name: "Welcome Back" })).toBeInTheDocument();
    await u.type(screen.getByLabelText("Email"), "a@b.com");
    await u.type(screen.getByLabelText("Password"), "password123");
    await u.click(screen.getByRole("button", { name: "Sign in" }));

    expect(authApi.login).toHaveBeenCalledWith("a@b.com", "password123");
    expect(onDone).toHaveBeenCalled();
    expect(getToken()).toBe("tok-1");
    expect(getUser()).toEqual({ name: "Ann", email: "a@b.com" });
  });

  it("shows a readable message for wrong credentials and stays on the form", async () => {
    const onDone = vi.fn();
    vi.spyOn(authApi, "login").mockRejectedValue(new ApiError(401, "invalid_credentials"));
    const u = userEvent.setup();
    render(<Auth onDone={onDone} />);

    await u.type(screen.getByLabelText("Email"), "a@b.com");
    await u.type(screen.getByLabelText("Password"), "nope-nope");
    await u.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong email or password.");
    expect(onDone).not.toHaveBeenCalled();
    expect(getToken()).toBeNull();
  });

  it("switches to registration, sends the name, and clears the error on switch", async () => {
    const onDone = vi.fn();
    vi.spyOn(authApi, "login").mockRejectedValue(new ApiError(500, "internal_error"));
    const register = vi.spyOn(authApi, "register").mockResolvedValue({ token: "tok-2", user: { id: "u2", email: "c@d.com", name: "Cleo" } });
    const u = userEvent.setup();
    render(<Auth onDone={onDone} />);

    await u.type(screen.getByLabelText("Email"), "c@d.com");
    await u.type(screen.getByLabelText("Password"), "password123");
    await u.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /Create an account/ }));
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await u.type(screen.getByLabelText("Your name"), "Cleo");
    await u.click(screen.getByRole("button", { name: "Create account" }));
    expect(register).toHaveBeenCalledWith("c@d.com", "password123", "Cleo");
    expect(onDone).toHaveBeenCalled();
  });
});
