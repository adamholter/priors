import { globSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests import modules that use the app's `@/` alias. The shell and git tests start real processes: on a busy machine
// (the Mac runs scrapes and dev servers) they pass slowly, so they get a minute instead of vitest's 5 seconds.
// Tests read the checked-in snapshot, never the live one: on Vercel (`VERCEL` set) `loadSnapshot` would otherwise fetch
// whatever data-live holds that minute, so the deploy gate could fail on data that the local run never saw.
const base = { testTimeout: 60_000, env: { SNAPSHOT_BASE_URL: "" } };
const resolve = { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } };

// A new process per test file spent almost half of the suite's CPU on starting and importing the same modules again. Files now
// share their worker's modules, except those that change something another file could see: mocks, the environment, globals.
// They are found by their text, so a new test needs no setting. A test that only fails beside others belongs in this pattern.
const TESTS = "{src,scripts,convex}/**/*.test.{ts,tsx}";
const CHANGES_GLOBALS = /\bvi\.|process\.(env|chdir|argv|exit|on)\b|globalThis|\bglobal\.|Object\.defineProperty/;
const own = globSync(TESTS)
  .filter((f) => CHANGES_GLOBALS.test(readFileSync(f, "utf8")))
  .map((f) => f.replace(/[[\](){}*?!]/g, "\\$&"));

export default defineConfig({
  test: {
    // A worker that keeps its modules grows to about 500 MB. Four finish sooner than one per core did, in about the same memory.
    maxWorkers: Math.min(4, availableParallelism()),
    projects: [
      {
        resolve,
        test: {
          ...base,
          name: "shared",
          include: [TESTS, "*.test.ts"],
          exclude: ["**/node_modules/**", ...own],
          isolate: false,
        },
      },
      { resolve, test: { ...base, name: "own process", include: own } },
    ],
  },
});
