import { smtpFromEnv, type SmtpConfig } from "./mailer.js";

export interface RateLimitRule { limit: number; windowMs: number }

/**
 * The wait one account gets after a run of failed sign-ins.
 *
 * The IP limit alone leaves the account itself unprotected: an attacker with many addresses
 * gets a fresh budget per address and can guess one password forever. Counting failures per
 * account closes that, and the wait grows with the run so a slow guesser pays more each time.
 */
export interface AccountLockRule {
  /** Failed sign-ins inside the window before the account has to wait. */
  limit: number;
  /** How long a failure is remembered. */
  windowMs: number;
  /** The wait after the first block. Later blocks step up to `maxLockMs`. */
  firstLockMs: number;
  /** The longest an account can be held back. */
  maxLockMs: number;
}

export const DEFAULT_ACCOUNT_LOCK: AccountLockRule = {
  limit: 5,
  windowMs: 60 * 60_000,
  firstLockMs: 60_000,
  maxLockMs: 60 * 60_000,
};

/**
 * Login is guessed often; registration is abused for spam. Both are counted per IP address.
 *
 * The login budget is deliberately generous: a campus, an office or a mobile carrier puts many
 * people behind one address, and a tight limit there locks out everyone because of one person's
 * typos. Guessing is stopped per account and per address-and-account instead, where it does not
 * touch anybody else.
 */
export const DEFAULT_RATE_LIMITS: { login: RateLimitRule; register: RateLimitRule; pair: RateLimitRule } = {
  login: { limit: 60, windowMs: 15 * 60_000 },
  register: { limit: 20, windowMs: 60 * 60_000 },
  pair: { limit: 10, windowMs: 15 * 60_000 },
};

export interface Config {
  port: number;
  jwtSecret: string;
  /** Base origin used to build the Meta OAuth callback URI. */
  oauthBaseUrl?: string;
  /** Absolute origin the outside world reaches this API on; needed for public image links (Instagram). */
  publicMediaBaseUrl?: string;
  imageStorageDir?: string;
  /** Origin the browser app is served from; used to build reset and verification links. */
  webBaseUrl?: string;
  /** SMTP relay for transactional mail. Null means the mail is written to the log instead. */
  smtp?: SmtpConfig | null;
  /** Shared secret the host's cron job presents to /internal/sweep. Unset means the route is off. */
  cronSecret?: string;
  /**
   * How long one owner's repeated read is answered without asking the database again.
   *
   * Zero turns it off. It is short because it is a cushion for moving around the app, not a copy
   * of the data: any write the owner makes drops what is held for them.
   */
  readCacheTtlMs?: number;
  /**
   * How many proxies in front of this process may be trusted for the client address.
   *
   * Behind a host's proxy the socket address is the proxy, so without this every visitor looks
   * like one client and a per-address limit becomes a limit on the whole world. It must match the
   * real chain: trusting more hops than exist lets a caller choose its own address.
   */
  trustProxy?: number;
  /** Overrides for the auth rate limits; omitted fields fall back to DEFAULT_RATE_LIMITS. */
  rateLimits?: { login?: RateLimitRule; register?: RateLimitRule; pair?: RateLimitRule; account?: AccountLockRule };
}

/** Long enough to cover a visit that moves between screens, short enough to stay a cushion. */
export const DEFAULT_READ_CACHE_SECONDS = 10;

const positive = (raw: string | undefined, fallback: number) => {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 16) throw new Error("JWT_SECRET must be set (16+ chars)");
  const login = {
    limit: positive(env.LOGIN_RATE_LIMIT, DEFAULT_RATE_LIMITS.login.limit),
    windowMs: positive(env.LOGIN_RATE_WINDOW_MINUTES, DEFAULT_RATE_LIMITS.login.windowMs / 60_000) * 60_000,
  };
  const register = {
    limit: positive(env.REGISTER_RATE_LIMIT, DEFAULT_RATE_LIMITS.register.limit),
    windowMs: positive(env.REGISTER_RATE_WINDOW_MINUTES, DEFAULT_RATE_LIMITS.register.windowMs / 60_000) * 60_000,
  };
  const readCacheSeconds = Number(env.READ_CACHE_TTL_SECONDS ?? DEFAULT_READ_CACHE_SECONDS);
  const pair = {
    limit: positive(env.LOGIN_PAIR_RATE_LIMIT, DEFAULT_RATE_LIMITS.pair.limit),
    windowMs: positive(env.LOGIN_PAIR_RATE_WINDOW_MINUTES, DEFAULT_RATE_LIMITS.pair.windowMs / 60_000) * 60_000,
  };
  const account = {
    limit: positive(env.LOGIN_ACCOUNT_LIMIT, DEFAULT_ACCOUNT_LOCK.limit),
    windowMs: positive(env.LOGIN_ACCOUNT_WINDOW_MINUTES, DEFAULT_ACCOUNT_LOCK.windowMs / 60_000) * 60_000,
    firstLockMs: positive(env.LOGIN_ACCOUNT_LOCK_SECONDS, DEFAULT_ACCOUNT_LOCK.firstLockMs / 1_000) * 1_000,
    maxLockMs: positive(env.LOGIN_ACCOUNT_MAX_LOCK_MINUTES, DEFAULT_ACCOUNT_LOCK.maxLockMs / 60_000) * 60_000,
  };
  return {
    port: Number(env.PORT ?? 3000),
    readCacheTtlMs: (Number.isFinite(readCacheSeconds) && readCacheSeconds > 0 ? Math.floor(readCacheSeconds) : DEFAULT_READ_CACHE_SECONDS) * 1_000,
    jwtSecret,
    imageStorageDir: env.IMAGE_STORAGE_DIR || undefined,
    oauthBaseUrl: env.OAUTH_BASE_URL?.replace(/\/+$/, "") || undefined,
    publicMediaBaseUrl: env.PUBLIC_MEDIA_BASE_URL?.replace(/\/+$/, "") || undefined,
    webBaseUrl: (env.WEB_BASE_URL || "http://localhost:5173").replace(/\/+$/, ""),
    cronSecret: env.CRON_SECRET || undefined,
    trustProxy: env.TRUST_PROXY_HOPS ? positive(env.TRUST_PROXY_HOPS, 1) : undefined,
    smtp: smtpFromEnv(env),
    rateLimits: { login, register, pair, account },
  };
}
