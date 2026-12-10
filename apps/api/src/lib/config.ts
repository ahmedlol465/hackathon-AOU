import { smtpFromEnv, type SmtpConfig } from "./mailer.js";

export interface RateLimitRule { limit: number; windowMs: number }

/** Login is guessed often; registration is abused for spam. Both are counted per IP address. */
export const DEFAULT_RATE_LIMITS: { login: RateLimitRule; register: RateLimitRule } = {
  login: { limit: 10, windowMs: 15 * 60_000 },
  register: { limit: 20, windowMs: 60 * 60_000 },
};

export interface Config {
  port: number;
  jwtSecret: string;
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
  /** Overrides for the auth rate limits; omitted fields fall back to DEFAULT_RATE_LIMITS. */
  rateLimits?: { login?: RateLimitRule; register?: RateLimitRule };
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
  return {
    port: Number(env.PORT ?? 3000),
    readCacheTtlMs: (Number.isFinite(readCacheSeconds) && readCacheSeconds > 0 ? Math.floor(readCacheSeconds) : DEFAULT_READ_CACHE_SECONDS) * 1_000,
    jwtSecret,
    imageStorageDir: env.IMAGE_STORAGE_DIR || undefined,
    publicMediaBaseUrl: env.PUBLIC_MEDIA_BASE_URL?.replace(/\/+$/, "") || undefined,
    webBaseUrl: (env.WEB_BASE_URL || "http://localhost:5173").replace(/\/+$/, ""),
    cronSecret: env.CRON_SECRET || undefined,
    smtp: smtpFromEnv(env),
    rateLimits: { login, register },
  };
}
