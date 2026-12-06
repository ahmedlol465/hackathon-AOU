import type { LoginInput, RegisterInput } from "@aou/shared";
import { AppError } from "../../core/errors.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import type { AuthRepository } from "./auth.repository.js";

export function createAuthService(repository: AuthRepository, sign: (id: string) => string) {
  const result = (user: { id: string; name: string; email: string }) => ({ token: sign(user.id), user: { id: user.id, name: user.name, email: user.email } });
  return {
    async register(data: RegisterInput) {
      const user = await repository.createUser({ email: data.email, name: data.name, passwordHash: await hashPassword(data.password) });
      if (!user) throw new AppError(409, "email_taken");
      return result(user);
    },
    async login(data: LoginInput) {
      const user = await repository.findUserByEmail(data.email);
      if (!user || !await verifyPassword(data.password, user.passwordHash)) throw new AppError(401, "invalid_credentials");
      return result(user);
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
