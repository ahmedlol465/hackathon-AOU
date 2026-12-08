import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { AppError } from "../../core/errors.js";
import type { AppContext } from "../../http/context.js";
import { route } from "../../http/route.js";

/**
 * The endpoint the host's cron job calls.
 *
 * Shared hosting has no always-running worker: the process sleeps when no one visits, so the
 * in-process timers stop and scheduled posts and stalled generations wait. The cron job pokes this
 * route instead, and it runs both passes once.
 *
 * Guarded by a shared secret rather than a user session, because a cron job has no user. With no
 * CRON_SECRET configured the route does not exist at all.
 */
const sameSecret = (given: string, expected: string) =>
  timingSafeEqual(createHash("sha256").update(given).digest(), createHash("sha256").update(expected).digest());

export function createOpsModule(context: AppContext) {
  const router = Router();
  router.get("/internal/sweep", route(async (req, res) => {
    const secret = context.config.cronSecret;
    if (!secret) throw new AppError(404, "not_found");
    const given = req.get("x-cron-key") ?? (typeof req.query.key === "string" ? req.query.key : "");
    if (!given || !sameSecret(given, secret)) throw new AppError(401, "unauthorized");
    if (!context.maintenance) throw new AppError(503, "maintenance_unavailable");
    await context.maintenance();
    res.json({ ok: true, sweptAt: new Date().toISOString() });
  }));
  return router;
}
