import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { layoutEditorSavePlugin } from "../dev/layout-editor/layout-editor-save-plugin.mjs";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  publicDir: "static",
  plugins: [svelte(), layoutEditorSavePlugin()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  // Svelte's browser export supports component tests mounted in jsdom.
  resolve: {
    conditions: ["browser"],
  },
  test: {
    setupFiles: ["./vitest.setup.ts"],
  },
  server: {
    // board.ts imports backend/data/board.json, one directory above this app.
    fs: {
      allow: [path.resolve(frontendRoot, "..")],
    },
    proxy: {
      // Local dev: `python -m dev.serve` runs the API on 127.0.0.1:8000.
      "/api": "http://127.0.0.1:8000",
    },
  },
});
