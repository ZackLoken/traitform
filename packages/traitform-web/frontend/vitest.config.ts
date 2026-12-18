import { join, posix, relative } from "node:path";

import { normalizePath } from "vite";
import { defineConfig, mergeConfig } from "vitest/config";

import { nonTestSources } from "./scripts/routeReads.mjs";
import tsconfig from "./tsconfig.json" with { type: "json" };
import viteConfig from "./vite.config";

// The app's source directory, relative to this one, as tsconfig.json includes it.
const [SRC] = tsconfig.include;
const SOURCE_DIRECTORY = join(import.meta.dirname, SRC);

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      // A zone six hours west of UTC, so a late evening there is the next day in UTC.
      env: { TZ: "America/Chicago" },
      setupFiles: [join(SRC, "test", "setup.ts")],
      include: [posix.join(SRC, "**", "*.test.{ts,tsx}"), "scripts/**/*.test.mjs"],
      css: false,
      restoreMocks: true,
      unstubGlobals: true,
      coverage: {
        provider: "v8",
        include: nonTestSources(SOURCE_DIRECTORY).map((file) =>
          normalizePath(relative(import.meta.dirname, file)),
        ),
        // The suite's AST-remapped V8 coverage under vitest 5 on this tree, rounded down:
        // statements 90.73, branches 82.75, functions 85.79, lines 92.4.
        thresholds: { statements: 90, branches: 82, functions: 85, lines: 92 },
      },
    },
  }),
);
