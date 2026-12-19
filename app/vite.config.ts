import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  // PGlite ships its own WASM; Vite must not pre-bundle it.
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  server: { port: 4332, strictPort: true, host: "127.0.0.1", fs: { allow: [repoRoot] } },
  build: { outDir: "../dist/app", emptyOutDir: true, target: "es2022" },
});
