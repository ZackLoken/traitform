/** The application built and served for the walk, with a browser. */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { type Browser, type BrowserContext, chromium } from "@playwright/test";
import { build, preview, type PreviewServer } from "vite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** The first port tried. Vite takes the next one that is free. */
const PORT = 4310;

export interface Served { url: string; browser: Browser; open: (wide: number, high?: number) => Promise<BrowserContext>; close: () => Promise<void> }

/** Build the application with the names of its functions kept, so that an error says where, serve it on a free port and start a browser. Closing stops both. */
export async function serve(): Promise<Served> {
  await build({ root: ROOT, logLevel: "error", build: { minify: false } });
  const server: PreviewServer = await preview({ root: ROOT, logLevel: "warn", preview: { host: "127.0.0.1", port: PORT, strictPort: false } });
  const browser = await chromium.launch({ channel: "msedge" });
  const url = server.resolvedUrls?.local[0] ?? "";
  return {
    url, browser,
    async open(wide, high = Math.round((wide * 9) / 16)) {
      const context = await browser.newContext({ viewport: { width: wide, height: high } });
      await context.route("**/local/**", (route) => route.fulfill({ path: join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname)) }));
      return context;
    },
    async close() { await browser.close(); await server.close(); },
  };
}
