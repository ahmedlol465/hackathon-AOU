import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Account, ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput } from "@aou/shared";
import { AppError } from "../../core/errors.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import type { Mailer } from "../../lib/mailer.js";
import type { AuthRepository } from "./auth.repository.js";
import type { LoginGuard } from "./login-guard.js";

/** A reset link works once, for an hour. A verification link lasts a day. */
export const RESET_TTL_MS = 60 * 60_000;
export const VERIFY_TTL_MS = 24 * 60 * 60_000;
const DEFAULT_WEB_BASE_URL = "http://localhost:5173";

const hashToken = (raw: string) => createHash("sha256").update(raw).digest("hex");

export function createAuthService(
  repository: AuthRepository,
  sign: (id: string) => string,
  options: { mailer: Mailer; webBaseUrl?: string; guard?: LoginGuard; verify?: typeof verifyPassword },
) {
  const base = (options.webBaseUrl ?? DEFAULT_WEB_BASE_URL).replace(/\/+$/, "");
  const verify = options.verify ?? verifyPassword;
  // A throwaway hash to check a password against when the address has no account. Without it a
  // sign-in for an unknown address returns in a millisecond while a known one pays for the key
  // derivation, and that difference tells anyone which addresses are registered.
  let decoy: Promise<string> | undefined;
  const decoyHash = () => decoy ??= hashPassword(randomBytes(16).toString("hex"));
  const result = (user: { id: string; name: string; email: string }) => ({ token: sign(user.id), user: { id: user.id, name: user.name, email: user.email } });

  /** Issues a fresh one-time token, invalidating any earlier one of the same kind. */
  const issue = async (userId: string, kind: "reset" | "verify") => {
    const raw = randomBytes(32).toString("base64url");
    await repository.deleteAuthTokens(userId, kind);
    await repository.createAuthToken({
      id: randomUUID(), userId, kind, tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + (kind === "reset" ? RESET_TTL_MS : VERIFY_TTL_MS)).toISOString(),
    });
    return raw;
  };

  const sendReset = async (email: string, raw: string) => {
    await options.mailer.send({
      to: email,
      subject: "Reset your Sanad password",
      text: `Someone asked to reset the password for this account.\n\nOpen this link to choose a new one:\n${base}/reset-password?token=${raw}\n\nThe link works once and expires in an hour. If this was not you, ignore this message: your password stays as it is.`,
    });
  };

  const sendVerification = async (email: string, raw: string) => {
    await options.mailer.send({
      to: email,
      subject: "Confirm your email address",
      text: `Confirm that this address belongs to you:\n${base}/verify-email?token=${raw}\n\nThe link expires in 24 hours.`,
    });
  };

  /** Mail problems must never fail a registration or reveal an address; they are logged instead. */
  const trySend = async (work: () => Promise<unknown>) => {
    try { await work(); } catch (e) { console.error("Mail delivery failed", (e as Error).message); }
  };

  return {
    async register(data: RegisterInput) {
      const user = await repository.createUser({ email: data.email, name: data.name, passwordHash: await hashPassword(data.password) });
      if (!user) throw new AppError(409, "email_taken");
      await trySend(async () => sendVerification(user.email, await issue(user.id, "verify")));
      return result(user);
    },
    async login(data: LoginInput, context: { ip?: string } = {}) {
      // Checked before the password is read: an account that is waiting costs the attacker a
      // query, not a guess.
      await options.guard?.check(data.email, context.ip);
      const user = await repository.findUserByEmail(data.email);
      const matches = await (user
        ? verify(data.password, user.passwordHash)
        : decoyHash().then((hash) => verify(data.password, hash)).then(() => false));
      if (!user || !matches) {
        await options.guard?.recordFailure(data.email, context.ip);
        throw new AppError(401, "invalid_credentials");
      }
      await options.guard?.clear(data.email, context.ip);
      return result(user);
    },
    /** Always the same answer: the caller learns nothing about which addresses have accounts. */
    async forgotPassword(data: ForgotPasswordInput) {
      const user = await repository.findUserByEmail(data.email);
      if (user) await trySend(async () => sendReset(user.email, await issue(user.id, "reset")));
      return { requested: true };
    },
    async resetPassword(data: ResetPasswordInput) {
      const userId = await repository.consumeAuthToken(hashToken(data.token), "reset", new Date().toISOString());
      if (!userId) throw new AppError(400, "invalid_token");
      await repository.updatePassword(userId, await hashPassword(data.password));
      // A reset signs every other outstanding link out of usefulness.
      await repository.deleteAuthTokens(userId, "reset");
      await repository.deleteAuthTokens(userId, "verify");
      return { reset: true };
    },
    async verifyEmail(token: string) {
      const userId = await repository.consumeAuthToken(hashToken(token), "verify", new Date().toISOString());
      if (!userId) throw new AppError(400, "invalid_token");
      const at = new Date().toISOString();
      await repository.markEmailVerified(userId, at);
      return { verified: true, emailVerifiedAt: at };
    },
    async resendVerification(userId: string) {
      const user = await repository.getUser(userId);
      if (!user) throw new AppError(404, "not_found");
      if (await repository.getEmailVerifiedAt(userId)) throw new AppError(409, "already_verified");
      await trySend(async () => sendVerification(user.email, await issue(user.id, "verify")));
      return { sent: true };
    },
    async account(userId: string): Promise<Account> {
      const user = await repository.getUser(userId);
      if (!user) throw new AppError(404, "not_found");
      return { id: user.id, name: user.name, email: user.email, emailVerifiedAt: await repository.getEmailVerifiedAt(userId) };
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
