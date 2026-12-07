import { ownedBusiness } from "../../core/access.js";
import type { UsageRepository } from "./usage.repository.js";
export function createUsageService(repository: UsageRepository) {
  return {
    /** Totals for the owner's businesses, or for one business when an id is given. */
    async summary(ownerId: string, businessId?: string) {
      if (businessId) await ownedBusiness(repository, ownerId, businessId);
      const rows = await repository.listUsage(ownerId, { limit: 1000, ...(businessId ? { businessId } : {}) });
      const byModel: Record<string, { calls: number; promptTokens: number; completionTokens: number; errors: number }> = {};
      for (const row of rows) {
        const model = (byModel[row.model] ??= { calls: 0, promptTokens: 0, completionTokens: 0, errors: 0 });
        model.calls++; model.promptTokens += row.promptTokens ?? 0; model.completionTokens += row.completionTokens ?? 0;
        if (!row.ok) model.errors++;
      }
      return { calls: rows.length, errors: rows.filter((r) => !r.ok).length, byModel, recent: rows.slice(0, 20) };
    },
  };
}
export type UsageService = ReturnType<typeof createUsageService>;
