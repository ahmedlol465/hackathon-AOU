import type { Store } from "./contracts.js";

/** Only selected methods cross the module boundary. Bind class methods so adapters
 * retain their connection/state, without exposing the whole application's Store. */
export function selectRepository<const K extends readonly (keyof Store)[]>(store: Store, keys: K): Pick<Store, K[number]> {
  return Object.freeze(Object.fromEntries(keys.map((key) => [key, store[key].bind(store)]))) as Pick<Store, K[number]>;
}
