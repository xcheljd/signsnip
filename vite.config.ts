import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  root: path.join(import.meta.dirname, "web"),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.join(import.meta.dirname, "web/src") } },
  server: { port: 7048, strictPort: true, host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:7047" } },
  build: { outDir: path.join(import.meta.dirname, "web/dist"), emptyOutDir: true },
});
