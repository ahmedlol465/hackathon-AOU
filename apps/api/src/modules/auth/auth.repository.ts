import type { Store } from "../../storage/contracts.js";
import { selectRepository } from "../../storage/select-repository.js";
export const createAuthRepository = (store: Store) => selectRepository(store, [
  "createUser", "findUserByEmail", "getUser", "updatePassword",
  "createAuthToken", "consumeAuthToken", "deleteAuthTokens", "markEmailVerified", "getEmailVerifiedAt",
]);
export type AuthRepository = ReturnType<typeof createAuthRepository>;
