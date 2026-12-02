export interface Config { port: number; jwtSecret: string; imageStorageDir?: string }
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 16) throw new Error("JWT_SECRET must be set (16+ chars)");
  return { port: Number(env.PORT ?? 3000), jwtSecret, imageStorageDir: env.IMAGE_STORAGE_DIR || undefined };
}
