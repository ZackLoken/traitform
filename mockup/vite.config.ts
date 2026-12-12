import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { parse } from "yaml";

/** The folder of the design's own files, which the application and the walk both read. */
export const DESIGN = fileURLToPath(
  new URL("../../../.claude/records/designs/application", import.meta.url),
);

/** Import a design file as the data it holds. */
const yaml: Plugin = {
  name: "yaml",
  transform: (code, id) =>
    id.endsWith(".yaml")
      ? { code: `export default ${JSON.stringify(parse(code))}`, map: null }
      : null,
};

export default defineConfig({
  plugins: [react(), tailwindcss(), yaml],
  resolve: { alias: { "@design": DESIGN } },
  server: {
    host: "127.0.0.1",
    port: 4180,
    strictPort: true,
    fs: { allow: [".", DESIGN, realpathSync(DESIGN)] },
    watch: { ignored: ["**/local/**"] },
  },
});
