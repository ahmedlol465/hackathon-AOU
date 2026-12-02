import type { Express } from "express";
import type { AppContext } from "../http/context.js";
import type { Http } from "../http/helpers.js";
import type { AuthedRequest } from "../http/helpers.js";

export function usageRoutes(app: Express, ctx: AppContext, h: Http) {
  const { store } = ctx;
  const { requireAuth } = h;
  // Cost tracking: aggregated LLM usage plus the most recent calls. Any signed-in user can read it (single-tenant MVP).
  app.get("/usage", requireAuth, async (_req: AuthedRequest, res) => {
    const rows = await store.listUsage(1000);
    const byModel: Record<string, { calls: number; promptTokens: number; completionTokens: number; errors: number }> = {};
    for (const r of rows) {
      const m = (byModel[r.model] ??= { calls: 0, promptTokens: 0, completionTokens: 0, errors: 0 });
      m.calls++;
      m.promptTokens += r.promptTokens ?? 0;
      m.completionTokens += r.completionTokens ?? 0;
      if (!r.ok) m.errors++;
    }
    res.json({ calls: rows.length, errors: rows.filter((r) => !r.ok).length, byModel, recent: rows.slice(0, 20) });
  });
}
