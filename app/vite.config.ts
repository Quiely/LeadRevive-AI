import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  // Lets a problem report say which release it came from.
  define: { __APP_VERSION__: JSON.stringify((process.env.CF_PAGES_COMMIT_SHA ?? "local").slice(0, 7)) },
  // PGlite ships its own WASM; Vite must not pre-bundle it.
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  server: { port: 4332, strictPort: true, host: "127.0.0.1", fs: { allow: [repoRoot] } },
  build: { outDir: "../dist/app", emptyOutDir: true, target: "es2022",
    rollupOptions: { input: { index: fileURLToPath(new URL("index.html", import.meta.url)), market: fileURLToPath(new URL("market.html", import.meta.url)) } } },
});
