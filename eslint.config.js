import js from "@eslint/js";
import tseslint from "typescript-eslint";
export default tseslint.config(
  { ignores: ["**/dist/**", "**/dist-types/**", "**/coverage/**", "**/node_modules/**", "**/*.tsbuildinfo", "build/**", ".local/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
