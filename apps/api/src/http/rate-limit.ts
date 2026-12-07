import type { Request, RequestHandler } from "express";
import { AppError } from "../core/errors.js";
import type { RateLimitRule } from "../lib/config.js";

/**
 * Fixed-window counter per key, kept in process memory.
 *
 * It protects a single instance: counts reset on restart and are not shared between
 * replicas. A deployment with more than one API process needs a shared store (Redis).
 */
export function createRateLimiter(rule: RateLimitRule, now: () => number = Date.now) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const prune = (at: number) => {
    for (const [key, bucket] of buckets) if (bucket.resetAt <= at) buckets.delete(key);
  };
  return {
    check(key: string) {
      const at = now();
      if (buckets.size > 5_000) prune(at);
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= at) {
        buckets.set(key, { count: 1, resetAt: at + rule.windowMs });
        return { allowed: true, retryAfterMs: 0 };
      }
      bucket.count += 1;
      return bucket.count <= rule.limit ? { allowed: true, retryAfterMs: 0 } : { allowed: false, retryAfterMs: bucket.resetAt - at };
    },
    get size() { return buckets.size; },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;

/** Express middleware: one counter per client IP (plus whatever `keyOf` adds). */
export function rateLimit(limiter: RateLimiter, keyOf: (req: Request) => string = (req) => req.ip ?? "unknown"): RequestHandler {
  return (req, res, next) => {
    const { allowed, retryAfterMs } = limiter.check(keyOf(req));
    if (allowed) return next();
    const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    res.set("retry-after", String(retryAfterSeconds));
    next(new AppError(429, "too_many_attempts", { retryAfterSeconds }));
  };
}
