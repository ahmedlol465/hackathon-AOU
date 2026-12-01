import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The browser calls /api/*; in dev Vite forwards it to the API (default http://localhost:3000).
const target = process.env.API_URL ?? "http://localhost:3000";
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": { target, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, "") } } },
});
