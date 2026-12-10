import { createHash } from "node:crypto";
import { AppError } from "../../core/errors.js";
import type { AccountLockRule } from "../../lib/config.js";
import type { RateLimitStore } from "../../storage/contracts.js";

/**
 * Counts failed sign-ins against the account itself.
 *
 * The address-based limit alone protects the server but not the person: someone guessing a
 * password from a thousand addresses gets a thousand fresh budgets, so a single account can be
 * hammered forever. Counting the failures per account closes that, and the wait after a block
 * doubles with each further block, so a patient guesser pays more every hour.
 *
 * Only failures are counted, and a successful sign-in clears the record: the person who finally
 * remembers their password is never left waiting for someone else's attempts. Keys are hashes,
 * so the counter table never holds an email address.
 *
 * Every call fails open. A broken counter must not lock people out of their own accounts; the
 * failure is logged and the sign-in proceeds.
 */
export function createLoginGuard(counters: RateLimitStore, rule: AccountLockRule, now: () => number = Date.now) {
  const digest = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  const failuresKey = (email: string) => `login-account:${digest(email)}`;
  const lockKey = (email: string) => `login-lock:${digest(email)}`;

  /** The wait after a run of failures: `firstLockMs` at the limit, doubling with each one after it. */
  const waitFor = (failures: number) => {
    const step = Math.max(0, failures - rule.limit);
    return Math.min(rule.maxLockMs, rule.firstLockMs * 2 ** step);
  };

  return {
    /** Throws 429 while the account is waiting. Called before any password is checked. */
    async check(email: string): Promise<void> {
      const at = now();
      const held = await counters.peekRateLimit(lockKey(email), new Date(at).toISOString()).catch((e: Error) => {
        console.error("Sign-in lock counter unavailable, allowing the attempt", e.message);
        return null;
      });
      if (!held) return;
      const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(held.resetAt) - at) / 1000));
      throw new AppError(429, "too_many_attempts", { retryAfterSeconds });
    },

    /** Records one wrong password, and starts the account's wait once it has had enough of them. */
    async recordFailure(email: string): Promise<void> {
      const at = new Date(now()).toISOString();
      const counted = await counters.hitRateLimit(failuresKey(email), rule.windowMs, at).catch((e: Error) => {
        console.error("Sign-in failure counter unavailable", e.message);
        return null;
      });
      if (!counted || counted.count < rule.limit) return;
      await counters.hitRateLimit(lockKey(email), waitFor(counted.count), at).catch((e: Error) => {
        console.error("Sign-in lock could not be set", e.message);
      });
    },

    /** A correct password clears the run, so one person's attempts never outlive their sign-in. */
    async clear(email: string): Promise<void> {
      await Promise.all([
        counters.resetRateLimit(failuresKey(email)).catch(() => undefined),
        counters.resetRateLimit(lockKey(email)).catch(() => undefined),
      ]);
    },
  };
}

export type LoginGuard = ReturnType<typeof createLoginGuard>;
