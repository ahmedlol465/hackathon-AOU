const TOKEN_KEY = "aou_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export const getUser = (): { name: string; email: string } | null => { try { return JSON.parse(localStorage.getItem("aou_user") ?? "null"); } catch { return null; } };
export const setUser = (u: { name: string; email: string } | null) => { if (u) localStorage.setItem("aou_user", JSON.stringify({ name: u.name, email: u.email })); else localStorage.removeItem("aou_user"); };
