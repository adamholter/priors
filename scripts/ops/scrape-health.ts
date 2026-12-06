/**
 * What the daily health check reads (`npm run scrape:health`): which sources are failing and since when, which have
 * not succeeded for a day, and what the scheduled job cost over the last 24 hours (from ~/priors/logs/scrape.log).
 * Reads the source cache (scripts/scrape/source-cache.ts); prints nothing secret.
 *   npm run scrape:health [-- --json]
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import os from "node:os";
import path from "node:path";
import { loadState } from "../scrape/source-cache";

const HOUR = 3_600_000;
const ago = (ms: number) => ms < HOUR ? `${Math.round(ms / 60_000)} min` : ms < 48 * HOUR ? `${(ms / HOUR).toFixed(1)} h` : `${(ms / 24 / HOUR).toFixed(1)} days`;

/** When each failing source's streak began, from the published snapshot (`failingSince`, older than the cache can know). */
export function snapshotFailingSince(snapshot: { sources: { sourceId: string; status: string; failingSince?: string }[] }): Map<string, number> {
  return new Map(snapshot.sources.filter((r) => r.status === "failed" && r.failingSince).map((r) => [r.sourceId, Date.parse(r.failingSince!)]));
}

export interface JobDay { runs: number; quiet: number; builds: number; published: number; wallSec: number; quietSec: number[] }
/** Totals over the log's runs that started after `since`. A run starts at "== <time> scrape" and ends at "== done". */
export function summarizeLog(log: string, since: number): JobDay {
  const day: JobDay = { runs: 0, quiet: 0, builds: 0, published: 0, wallSec: 0, quietSec: [] };
  let start: number | undefined;
  for (const line of log.split("\n")) {
    const begin = line.match(/^== (\S+) scrape /);
    if (begin) { const t = Date.parse(begin[1]); start = t >= since ? t : undefined; continue; }
    if (start === undefined) continue;
    if (/^TICK (build|full)/.test(line)) day.builds++;
    if (line.startsWith("TIMING published")) day.published++;
    const done = line.match(/^== done (\S+)( \(nothing new)?/);
    if (done) {
      const sec = (Date.parse(done[1]) - start) / 1000;
      day.runs++; day.wallSec += sec;
      if (done[2]) { day.quiet++; day.quietSec.push(sec); }
      start = undefined;
    }
  }
  return day;
}

if (process.argv[1]?.endsWith("scrape-health.ts")) {
  const now = Date.now();
  const state = loadState();
  const sources = Object.values(state.sources);
  let published = new Map<string, number>();
  try { published = snapshotFailingSince(JSON.parse(gunzipSync(readFileSync("data/snapshots/latest.json.gz")).toString("utf8"))); } catch { /* not in a checkout */ }
  const since = (s: (typeof sources)[number]) => Math.min(s.failingSince ?? s.at, published.get(s.id) ?? Infinity);
  const failing = sources.filter((s) => !s.ok).sort((a, b) => since(a) - since(b))
    .map((s) => ({ id: s.id, file: s.file, since: new Date(since(s)).toISOString(), for: ago(now - since(s)), tries: s.fails ?? 1, error: (s.error ?? "").slice(0, 160) }));
  const stale = sources.filter((s) => s.ok && now - s.at > 24 * HOUR).map((s) => ({ id: s.id, lastOk: ago(now - s.at) }));
  let job: JobDay | undefined;
  try { job = summarizeLog(readFileSync(path.join(os.homedir(), "priors/logs/scrape.log"), "utf8").slice(-8_000_000), now - 24 * HOUR); } catch { /* no log on this machine */ }
  const lastBuild = state.lastBuildAt ? ago(now - state.lastBuildAt) : "never";
  if (process.argv.includes("--json")) { console.log(JSON.stringify({ sources: sources.length, failing, stale, lastBuild, job })); process.exit(0); }
  console.log(`${sources.length} sources in the cache; last build ${lastBuild} ago.`);
  console.log(failing.length ? `Failing (${failing.length}):\n${failing.map((f) => `  ${f.id.padEnd(22)} for ${f.for.padEnd(9)} (${f.tries} tries, file ${f.file}): ${f.error}`).join("\n")}` : "No source is failing.");
  if (stale.length) console.log(`Not scraped successfully for over a day: ${stale.map((s) => `${s.id} (${s.lastOk})`).join(", ")}`);
  if (job) {
    const q = [...job.quietSec].sort((a, b) => a - b);
    console.log(`Last 24 h: ${job.runs} runs, ${job.quiet} with nothing new (median ${q.length ? q[q.length >> 1].toFixed(0) : "-"} s), ${job.builds} builds, ${job.published} published; ${Math.round(job.wallSec)} s of run time in all.`);
  }
}
