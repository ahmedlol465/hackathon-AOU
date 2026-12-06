import type { UsageRepository } from "./usage.repository.js";
export function createUsageService(repository: UsageRepository) {
  return {
    async summary() {
      const rows = await repository.listUsage(1000);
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
