import { createHash } from "node:crypto";
import { AppError } from "../../core/errors.js";
import type { AccountLockRule, RateLimitRule } from "../../lib/config.js";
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
export interface LoginGuardOptions {
  /**
   * Failures of one account from one address. Stricter than the account rule, so a single
   * machine guessing at one account is stopped early without touching anybody else's sign-in.
   */
  pair?: RateLimitRule;
  now?: () => number;
}

export function createLoginGuard(counters: RateLimitStore, rule: AccountLockRule, options: LoginGuardOptions = {}) {
  const now = options.now ?? Date.now;
  const digest = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  const failuresKey = (email: string) => `login-account:${digest(email)}`;
  const lockKey = (email: string) => `login-lock:${digest(email)}`;
  const pairKey = (email: string, ip: string) => `login-pair:${createHash("sha256").update(`${ip}|${email.trim().toLowerCase()}`).digest("hex")}`;

  /** The wait after a run of failures: `firstLockMs` at the limit, doubling with each one after it. */
  const waitFor = (failures: number) => {
    const step = Math.max(0, failures - rule.limit);
    return Math.min(rule.maxLockMs, rule.firstLockMs * 2 ** step);
  };

  return {
    /** Throws 429 while the account, or this address-and-account, is waiting. */
    async check(email: string, ip?: string): Promise<void> {
      const at = now();
      const iso = new Date(at).toISOString();
      const read = (key: string) => counters.peekRateLimit(key, iso).catch((e: Error) => {
        console.error("Sign-in counter unavailable, allowing the attempt", e.message);
        return null;
      });
      const held = await read(lockKey(email));
      const pair = options.pair && ip ? await read(pairKey(email, ip)) : null;
      const until = [held?.resetAt, pair && pair.count >= options.pair!.limit ? pair.resetAt : null]
        .filter((value): value is string => typeof value === "string")
        .map((value) => Date.parse(value))
        .sort((a, b) => b - a)[0];
      if (!until) return;
      throw new AppError(429, "too_many_attempts", { retryAfterSeconds: Math.max(1, Math.ceil((until - at) / 1000)) });
    },

    /** Records one wrong password, and starts the account's wait once it has had enough of them. */
    async recordFailure(email: string, ip?: string): Promise<void> {
      const at = new Date(now()).toISOString();
      if (options.pair && ip) {
        await counters.hitRateLimit(pairKey(email, ip), options.pair.windowMs, at).catch((e: Error) => {
          console.error("Sign-in pair counter unavailable", e.message);
          return null;
        });
      }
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
    async clear(email: string, ip?: string): Promise<void> {
      await Promise.all([
        counters.resetRateLimit(failuresKey(email)).catch(() => undefined),
        counters.resetRateLimit(lockKey(email)).catch(() => undefined),
        options.pair && ip ? counters.resetRateLimit(pairKey(email, ip)).catch(() => undefined) : undefined,
      ]);
    },
  };
}

export type LoginGuard = ReturnType<typeof createLoginGuard>;
