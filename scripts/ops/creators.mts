/**
 * Verified benchmark creators: who may edit a benchmark's page on Priors (convex/benchmarkPages.ts). Adam verifies a creator himself,
 * gets their Priors handle, then:
 *   npm run creators -- grant <benchmark> <handle> [--note "how verified"]
 *   npm run creators -- revoke <benchmark> <handle>
 *   npm run creators -- clear <benchmark>          remove every block creators added to that page
 *   npm run creators -- list [benchmark]
 * Claims sent from /benchmarks/claim (they also reach requests.json, kind "claim"):
 *   npm run creators -- claims
 *   npm run creators -- approve <claim id> --handle h [--note "how verified"]   h is the Priors handle the contact named, not the claim's sender
 *   npm run creators -- decline <claim id>
 * <benchmark> is an id, a name or a page slug, checked against the live data so a typo cannot grant a benchmark that does not exist.
 * Writes go to production (`npx convex run --prod`); add --dev for the dev deployment.
 */
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const dev = args.includes("--dev");
if (dev) args.splice(args.indexOf("--dev"), 1);
const note = flag("note"),
  as = flag("handle");
const [cmd, benchArg, handle] = args;

const call = (fn: string, payload: Record<string, unknown>) =>
  execFileSync("npx", ["convex", "run", ...(dev ? [] : ["--prod"]), `benchmarkPages:${fn}`, JSON.stringify(payload)], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
const run = (fn: string, payload: Record<string, unknown>) => console.log(call(fn, payload));
const claims = () =>
  JSON.parse(call("claims", {})) as { id: string; benchmarkId: string; contact: string; sentBy: string | null }[];

async function snapshot() {
  process.env.SNAPSHOT_BASE_URL ??= "https://raw.githubusercontent.com/adamholter/priors/data-live/data/snapshots";
  const { loadSnapshot } = await import("../../src/data/load");
  const s = await loadSnapshot();
  if (!s) throw new Error("Could not load the live benchmark data.");
  return s;
}

async function benchmarkId(name: string) {
  const { resolveBenchmark } = await import("../../src/agent/resolve");
  const s = await snapshot();
  const id = resolveBenchmark(s, name.replace(/^.*\/benchmarks\//, ""));
  if (!id) throw new Error(`No benchmark matches "${name}".`);
  console.error(`benchmark: ${id} (${s.benchmarks.find((b) => b.id === id)?.name})`);
  return id;
}

const usage =
  "usage: npm run creators -- grant|revoke <benchmark> <handle> [--note text] | clear <benchmark> | list [benchmark] | claims | approve <claim id> --handle h | decline <claim id>   (--dev for the dev deployment)";
if (cmd === "grant" || cmd === "revoke") {
  if (!benchArg || !handle) throw new Error(usage);
  run(cmd, {
    benchmarkId: await benchmarkId(benchArg),
    handle: handle.replace(/^@/, ""),
    ...(cmd === "grant" && note ? { note } : {}),
  });
} else if (cmd === "clear") {
  if (!benchArg) throw new Error(usage);
  run("clearPage", { benchmarkId: await benchmarkId(benchArg) });
} else if (cmd === "list") {
  run("list", benchArg ? { benchmarkId: await benchmarkId(benchArg) } : {});
} else if (cmd === "claims") {
  const open = claims();
  const s = open.length ? await snapshot() : null;
  // The sender types the benchmark's id into the request, so it is read against the live data here.
  console.log(
    JSON.stringify(
      open.map((c) => ({
        ...c,
        benchmark: s!.benchmarks.find((b) => b.id === c.benchmarkId)?.name ?? "NOT ON PRIORS",
      })),
      null,
      2,
    ),
  );
} else if (cmd === "approve") {
  if (!benchArg) throw new Error(usage);
  const c = claims().find((x) => x.id === benchArg);
  if (!c) throw new Error("No open claim has that id. See: npm run creators -- claims");
  if (!as)
    throw new Error(
      `Ask ${c.contact} which Priors handle is theirs, then approve with --handle.${c.sentBy ? ` (The claim was sent by @${c.sentBy}. Anyone can send a claim with someone else's contact, so have ${c.contact} confirm it.)` : ""}`,
    );
  const b = (await snapshot()).benchmarks.find((x) => x.id === c.benchmarkId);
  if (!b) throw new Error(`"${c.benchmarkId}" is not a benchmark on Priors.`);
  console.error(`benchmark: ${b.id} (${b.name})`);
  run("approve", { id: c.id, benchmarkId: b.id, handle: as.replace(/^@/, ""), ...(note ? { note } : {}) });
} else if (cmd === "decline") {
  if (!benchArg) throw new Error(usage);
  run("decline", { id: benchArg });
} else {
  console.error(usage);
  process.exit(1);
}
