import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createAuthRepository = (store: Store) => selectRepository(store, ["createUser", "findUserByEmail"]);
export type AuthRepository = ReturnType<typeof createAuthRepository>;
