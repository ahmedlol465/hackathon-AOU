const TOKEN_KEY = "aou_token";
const META_RETURN_BUSINESS_KEY = "aou_meta_return_business";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

/** Keeps the originating workspace in this tab while Meta navigates away and back. */
export const setMetaReturnBusiness = (businessId: string) => {
  try { sessionStorage.setItem(META_RETURN_BUSINESS_KEY, businessId); } catch { /* optional browser storage */ }
};
export const takeMetaReturnBusiness = (): string | null => {
  try {
    const businessId = sessionStorage.getItem(META_RETURN_BUSINESS_KEY);
    sessionStorage.removeItem(META_RETURN_BUSINESS_KEY);
    return businessId;
  } catch { return null; }
};

export const getUser = (): { name: string; email: string } | null => { try { return JSON.parse(localStorage.getItem("aou_user") ?? "null"); } catch { return null; } };
export const setUser = (u: { name: string; email: string } | null) => { if (u) localStorage.setItem("aou_user", JSON.stringify({ name: u.name, email: u.email })); else localStorage.removeItem("aou_user"); };
