import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: { alias: { "@aou/shared": fileURLToPath(new URL("./packages/shared/src/index.ts", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: { include: ["apps/**/*.test.{ts,tsx}", "packages/**/*.test.{ts,tsx}"], exclude: ["**/node_modules/**", "**/dist/**"] },
});
