/**
 * Serves the production build and runs the browser checks against it: smoke (every route, onboarding
 * end to end) and interactions (the builder's controls, link parity, one walk per page). CI runs this after `npm run build`.
 *   npm run build && npm run e2e
 * Smoke and the interaction shards (SHARD in interactions.mjs) run side by side: one after another they took
 * about 140s of every push, side by side about a third of that. E2E_SHARDS sets the interaction shard count.
 *
 * E2E_GROUP="i/n" (CI runs one group per runner) cuts the checks into six lanes and runs every n-th of them, so the n
 * groups together always cover all six. LANES is ordered so that two groups take about the same time.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** What Vercel packs into a route's function. It refuses one over 250 MB, and the daily snapshots once came to 190 MB of every route. */
const LIMIT_MB = 100;
for (const file of readdirSync(".next/server/app", { recursive: true }).filter((f) => f.endsWith(".nft.json"))) {
  const trace = path.join(".next/server/app", file);
  const mb =
    JSON.parse(readFileSync(trace, "utf8")).files.reduce(
      (sum, f) => sum + (statSync(path.join(path.dirname(trace), f), { throwIfNoEntry: false })?.size ?? 0),
      0,
    ) / 1e6;
  if (mb > LIMIT_MB)
    throw new Error(
      `${file} traces ${mb.toFixed(0)} MB into its function (limit ${LIMIT_MB}). See outputFileTracingExcludes in next.config.ts.`,
    );
}

const PORT = process.env.E2E_PORT ?? "48740";
const BASE = `http://localhost:${PORT}`;

const took = [];
const run = (script, tag, env = {}) =>
  new Promise((resolve) => {
    const t = Date.now();
    const child = spawn("node", [script], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, BASE, ...env } });
    for (const stream of [child.stdout, child.stderr]) {
      let rest = "";
      stream.on("data", (chunk) => {
        const lines = (rest + chunk).split("\n");
        rest = lines.pop();
        for (const l of lines) process.stdout.write(`[${tag}] ${l}\n`);
      });
      stream.on("end", () => {
        if (rest) process.stdout.write(`[${tag}] ${rest}\n`);
      });
    }
    child.on("close", (code) => {
      took.push(`${tag} ${((Date.now() - t) / 1000).toFixed(0)}s`);
      resolve(code ?? 1);
    });
  });
const SHARDS = Math.max(1, Number(process.env.E2E_SHARDS ?? 3));
const interactions = (i, n) => [
  "scripts/verify/interactions.mjs",
  n > 1 ? `interactions ${i}/${n}` : "interactions",
  n > 1 ? { SHARD: `${i}/${n}` } : {},
];
// Empty at the start of each run: a shard claims a check by making a folder here (interactions.mjs), so a free one takes the next.
// Only for one machine: the groups of E2E_GROUP run on different runners, so their shards are dealt a fixed share.
const CLAIMS = mkdtempSync(path.join(tmpdir(), "priors-e2e-"));
const smoke = (part) => ["scripts/verify/smoke.mjs", `smoke ${part}`, { SMOKE_PART: part }];
const LANES = [
  smoke("onboarding"),
  smoke("routes"),
  interactions(3, 4),
  interactions(2, 4),
  interactions(1, 4),
  interactions(0, 4),
];
const [GROUP, GROUPS] = (process.env.E2E_GROUP ?? "0/0").split("/").map(Number);
if (process.env.E2E_GROUP && !(GROUP >= 1 && GROUP <= GROUPS && GROUPS <= LANES.length)) {
  console.error(`E2E_GROUP must be i/n with 1 <= i <= n <= ${LANES.length}, not ${process.env.E2E_GROUP}`);
  process.exit(2);
}
const lanes = GROUPS
  ? LANES.filter((_, i) => i % GROUPS === GROUP - 1)
  : [
      ["scripts/verify/smoke.mjs", "smoke", {}],
      ...Array.from({ length: SHARDS }, (_, i) => {
        const [script, tag, env] = interactions(i, SHARDS);
        return [script, tag, { ...env, CLAIMS }];
      }),
    ];

// Next's own bin, not npx, so the kill reaches the server itself; and SIGKILL, because on SIGTERM it waited 5 s for idle connections.
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", PORT], {
  stdio: ["ignore", "inherit", "inherit"],
});
const stop = () => server.kill("SIGKILL");
process.on("exit", stop);

let code = 1;
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/privacy`)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
    if (i === 59) throw new Error("server did not start");
  }
  const t0 = Date.now();
  const codes = await Promise.all(lanes.map((lane) => run(...lane)));
  console.log(
    `e2e: ${codes.every((c) => c === 0) ? "all passed" : "FAILED"} in ${((Date.now() - t0) / 1000).toFixed(0)}s (${took.join(", ")})`,
  );
  code = codes.find((c) => c !== 0) ?? 0;
} finally {
  stop();
}
process.exit(code);
