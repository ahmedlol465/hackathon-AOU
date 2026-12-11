import js from "@eslint/js";
import tseslint from "typescript-eslint";
export default tseslint.config(
  { ignores: ["**/dist/**", "**/dist-types/**", "**/coverage/**", "**/node_modules/**", "**/*.tsbuildinfo"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The measurement scripts are plain Node programs: they print, time and fetch.
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: { console: "readonly", fetch: "readonly", performance: "readonly", setTimeout: "readonly", process: "readonly" },
    },
  },
);
