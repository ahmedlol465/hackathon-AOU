/** The permissions the connect flow asks for: list pages, post to them, and reach the linked Instagram account. */
export const META_SCOPES = ["pages_show_list", "pages_manage_posts", "pages_read_engagement", "instagram_basic", "instagram_content_publish"];

export interface MetaPage { id: string; name: string; accessToken: string; igUserId: string | null; igUsername: string | null }

export interface MetaClient {
  /** The Facebook sign-in dialog the browser is sent to. */
  oauthUrl(input: { state: string }): string;
  /** Turns the one-time `code` from the callback into a user access token. */
  exchangeCode(code: string): Promise<string>;
  /** Swaps a short-lived user token for a long-lived one, so page tokens do not expire in an hour. */
  longLived(userToken: string): Promise<string>;
  /** The pages this person administers, each with its own page token. */
  listPages(userToken: string): Promise<MetaPage[]>;
}

export interface MetaAppConfig { appId: string; appSecret: string; redirectUri: string; version?: string; apiBase?: string }

const DEFAULT_VERSION = "v21.0";
const DEFAULT_API = "https://graph.facebook.com";

/** Live Graph client. Every call is a plain fetch, so tests inject their own. */
export class GraphMetaClient implements MetaClient {
  private readonly version: string;
  private readonly apiBase: string;
  constructor(private cfg: MetaAppConfig, private fetchFn: typeof fetch = fetch) {
    this.version = cfg.version ?? DEFAULT_VERSION;
    this.apiBase = cfg.apiBase ?? DEFAULT_API;
  }
  oauthUrl({ state }: { state: string }): string {
    const params = new URLSearchParams({
      client_id: this.cfg.appId,
      redirect_uri: this.cfg.redirectUri,
      state,
      response_type: "code",
      scope: META_SCOPES.join(","),
    });
    return `https://www.facebook.com/${this.version}/dialog/oauth?${params.toString()}`;
  }
  private async get(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const query = new URLSearchParams(params).toString();
    const res = await this.fetchFn(`${this.apiBase}/${this.version}${path}?${query}`);
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & Record<string, unknown>;
    if (!res.ok) throw new Error(`meta ${res.status}: ${body.error?.message ?? "request failed"}`.slice(0, 300));
    return body;
  }
  async exchangeCode(code: string): Promise<string> {
    const body = await this.get("/oauth/access_token", {
      client_id: this.cfg.appId, client_secret: this.cfg.appSecret, redirect_uri: this.cfg.redirectUri, code,
    });
    if (typeof body.access_token !== "string") throw new Error("meta returned no access token");
    return body.access_token;
  }
  async longLived(userToken: string): Promise<string> {
    const body = await this.get("/oauth/access_token", {
      grant_type: "fb_exchange_token", client_id: this.cfg.appId, client_secret: this.cfg.appSecret, fb_exchange_token: userToken,
    });
    return typeof body.access_token === "string" ? body.access_token : userToken;
  }
  async listPages(userToken: string): Promise<MetaPage[]> {
    const body = await this.get("/me/accounts", {
      fields: "id,name,access_token,instagram_business_account{id,username}",
      access_token: userToken,
    });
    const data = Array.isArray(body.data) ? body.data : [];
    return data.flatMap((raw) => {
      const page = raw as { id?: string; name?: string; access_token?: string; instagram_business_account?: { id?: string; username?: string } };
      if (!page.id || !page.access_token) return [];
      return [{
        id: page.id,
        name: page.name ?? page.id,
        accessToken: page.access_token,
        igUserId: page.instagram_business_account?.id ?? null,
        igUsername: page.instagram_business_account?.username ?? null,
      }];
    });
  }
}

export function metaClientFromEnv(env: NodeJS.ProcessEnv = process.env, redirectUri?: string): MetaClient | null {
  const appId = env.META_APP_ID;
  const appSecret = env.META_APP_SECRET;
  if (!appId || !appSecret) return null;
  const base = (env.PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/+$/, "");
  const redirect = redirectUri ?? (base ? `${base}/integrations/meta/callback` : "");
  if (!redirect) return null;
  return new GraphMetaClient({ appId, appSecret, redirectUri: redirect, version: env.META_GRAPH_VERSION });
}
