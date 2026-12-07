import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Which business the current AI work belongs to.
 *
 * Usage is recorded by the provider itself, deep below the code that knows the business, so
 * the business is carried in async context: whatever calls the model for a business wraps the
 * call in `withBusiness`, and the usage hook reads it back. A call made outside any business
 * (nothing does today) is recorded with no business rather than guessed.
 */
const storage = new AsyncLocalStorage<{ businessId: string }>();

export function withBusiness<T>(businessId: string, work: () => T): T {
  return storage.run({ businessId }, work);
}

export function currentBusinessId(): string | null {
  return storage.getStore()?.businessId ?? null;
}
