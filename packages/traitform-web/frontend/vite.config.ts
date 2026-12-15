import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Relative: the config's own imports resolve before it applies tsconfig.json's paths.
import { bundleRecord } from "./scripts/bundleSource.mjs";
import { BACKEND_PORT, DEV_PROXY, LOOPBACK_HOST } from "./src/api/devProxy.generated";

const BACKEND = process.env.TRAITFORM_WEB_BACKEND ?? `http://${LOOPBACK_HOST}:${BACKEND_PORT}`;

export default defineConfig({
  plugins: [react(), tailwindcss(), bundleRecord()],
  resolve: { tsconfigPaths: true },
  server: {
    host: LOOPBACK_HOST,
    proxy: Object.fromEntries(
      DEV_PROXY.map(({ path, ws }) => [path, { target: BACKEND, changeOrigin: true, ws }]),
    ),
  },
  build: {
    outDir: "../src/traitform_web/static",
    emptyOutDir: true,
  },
});
