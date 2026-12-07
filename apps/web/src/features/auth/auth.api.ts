import { json } from "../../shared/api/http";
export interface AuthResult { token: string; user: { id: string; email: string; name: string } }
export interface Account { id: string; name: string; email: string; emailVerifiedAt: string | null }

export const authApi = {
  register: (email: string, password: string, name: string) => json<AuthResult>("POST", "/auth/register", { email, password, name }),
  login: (email: string, password: string) => json<AuthResult>("POST", "/auth/login", { email, password }),
  forgotPassword: (email: string) => json<{ requested: boolean }>("POST", "/auth/forgot-password", { email }),
  resetPassword: (token: string, password: string) => json<{ reset: boolean }>("POST", "/auth/reset-password", { token, password }),
  verifyEmail: (token: string) => json<{ verified: boolean; emailVerifiedAt: string }>("POST", "/auth/verify-email", { token }),
  me: () => json<Account>("GET", "/auth/me"),
};
