import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
  plugins: [svelte()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: "src/game/index.html",
    },
  },
  server: {
    proxy: {
      // Local dev: `python -m dev.serve` runs the API on 127.0.0.1:8000.
      "/api": "http://127.0.0.1:8000",
    },
  },
});
