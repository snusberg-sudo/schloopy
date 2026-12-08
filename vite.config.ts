import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5317, strictPort: true },
  // Dev only: the perf spike page (spike/perf.html) is crawled for dependencies at
  // startup, so the optimiser never reloads it mid-measurement. Builds ship only index.html.
  ...(command === "serve" ? { optimizeDeps: { entries: ["index.html", "spike/perf.html"] } } : {}),
}));
