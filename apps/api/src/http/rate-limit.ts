import type { Request, RequestHandler } from "express";
import { AppError } from "../core/errors.js";
import type { RateLimitRule } from "../lib/config.js";
import type { RateLimitStore } from "../storage/contracts.js";

export interface RateLimitDecision { allowed: boolean; retryAfterMs: number }

/**
 * Fixed-window counter per key, counted in shared storage (Postgres), not in this process.
 *
 * It used to be a Map in the API process, which meant a restart or a second instance forgot
 * every attempt and an attacker got a fresh budget. Counting in the database makes the limit
 * hold across restarts and instances. If the counter store itself fails, the request is let
 * through and the failure is logged: a database hiccup must not lock everyone out of signing in.
 */
export function createRateLimiter(rule: RateLimitRule, counters: RateLimitStore, options: { name: string; now?: () => number }) {
  const now = options.now ?? Date.now;
  return {
    async check(key: string): Promise<RateLimitDecision> {
      const at = now();
      try {
        // The name is part of the key: signing in, registering and asking for a reset link
        // are counted separately, so one cannot use up another's budget.
        const { count, resetAt } = await counters.hitRateLimit(`${options.name}:${key}`, rule.windowMs, new Date(at).toISOString());
        if (count <= rule.limit) return { allowed: true, retryAfterMs: 0 };
        return { allowed: false, retryAfterMs: Math.max(0, Date.parse(resetAt) - at) };
      } catch (e) {
        console.error("Rate limit counter unavailable, allowing the request", (e as Error).message);
        return { allowed: true, retryAfterMs: 0 };
      }
    },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;

/** Express middleware: one counter per client IP (plus whatever `keyOf` adds). */
export function rateLimit(limiter: RateLimiter, keyOf: (req: Request) => string = (req) => req.ip ?? "unknown"): RequestHandler {
  return (req, res, next) => {
    void limiter.check(keyOf(req)).then(({ allowed, retryAfterMs }) => {
      if (allowed) return next();
      const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
      res.set("retry-after", String(retryAfterSeconds));
      next(new AppError(429, "too_many_attempts", { retryAfterSeconds }));
    }).catch(next);
  };
}
