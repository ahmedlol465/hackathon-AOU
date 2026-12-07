export class AppError extends Error {
  constructor(readonly status: number, readonly code: string, readonly details: Record<string, unknown> = {}) { super(code); }
}

export async function aiOperation<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (e) {
    console.error("AI operation failed", (e as Error).message);
    throw (e as Error).message === "LLM_API_KEY not set"
      ? new AppError(503, "llm_not_configured") : new AppError(502, "llm_failed");
  }
}
