import { describe, expect, it, vi } from "vitest";
import { createAuthService } from "../../src/modules/auth/auth.service.js";
import type { AuthRepository } from "../../src/modules/auth/auth.repository.js";
import { hashPassword } from "../../src/lib/password.js";
import type { Mailer } from "../../src/lib/mailer.js";

const mailer: Mailer = { send: async () => "logged" };
const sign = (id: string) => `token-for-${id}`;

const repositoryWith = (user: { id: string; email: string; name: string; passwordHash: string } | null) =>
  ({ findUserByEmail: async () => user }) as unknown as AuthRepository;

describe("the cost of a sign-in", () => {
  it("derives a key even when the address has no account", async () => {
    const verify = vi.fn(async () => false);
    const service = createAuthService(repositoryWith(null), sign, { mailer, verify });
    await expect(service.login({ email: "nobody@b.com", password: "password123" })).rejects.toMatchObject({ status: 401 });

    // The password is checked against a throwaway hash, so an unknown address costs the same
    // work as a known one and the response time does not say which addresses are registered.
    expect(verify).toHaveBeenCalledTimes(1);
    const [password, hash] = verify.mock.calls[0] as unknown as [string, string];
    expect(password).toBe("password123");
    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
  });

  it("checks a known address against its own hash", async () => {
    const passwordHash = await hashPassword("password123");
    const verify = vi.fn(async () => true);
    const service = createAuthService(repositoryWith({ id: "u1", email: "a@b.com", name: "Ann", passwordHash }), sign, { mailer, verify });
    const signed = await service.login({ email: "a@b.com", password: "password123" });
    expect(signed).toEqual({ token: "token-for-u1", user: { id: "u1", name: "Ann", email: "a@b.com" } });
    expect(verify).toHaveBeenCalledWith("password123", passwordHash);
  });
});
