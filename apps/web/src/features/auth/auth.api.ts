import { json } from "../../shared/api/http";
export interface AuthResult { token: string; user: { id: string; email: string; name: string } }


export const authApi = {
  register: (email: string, password: string, name: string) => json<AuthResult>("POST", "/auth/register", { email, password, name }),
  login: (email: string, password: string) => json<AuthResult>("POST", "/auth/login", { email, password }),
};
