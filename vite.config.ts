import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5317, strictPort: true },
  // Dev only: crawl spike/perf.html and pre-bundle the dynamically imported Hairline
  // package at startup so Vite never re-optimises mid-load (especially in WebKit).
  // Builds ship only index.html.
  ...(command === "serve"
    ? { optimizeDeps: { entries: ["index.html", "spike/perf.html"], include: ["@lucasmarkes/hairline"] } }
    : {}),
}));
