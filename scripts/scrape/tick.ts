/**
 * The scheduled job's first step (scripts/ops/daily-scrape.sh): decides whether anything new reached any source since the
 * last build, without loading the build or most scrapers.
 *   - probeable sources: every URL they read last time is asked again (probe.ts); only a changed one is scraped
 *   - sources behind a browser, credentials or POST: scraped when their timer runs out
 *   - failed sources: retried every run for the first hour of a streak, then hourly
 * Exit 0: nothing new, skip the build. 10: build from the cache. 11: build with every source scraped (a new day, a
 * code change, a first run). 1: this check failed; the job then scrapes everything, as it did before the cache.
 * Usage: npx tsx scripts/scrape/tick.ts [--date YYYY-MM-DD] [--dry-run]
 */
import { execFileSync } from "node:child_process";
import { closeBrowser } from "./harness";
import { probeBytes, probeStats, sourceChanged } from "./probe";
import { isNoisy, loadState, saveState, type CacheState, type SourceState } from "./source-cache";
import { makeContext } from "./harness";
import { loadSources, scrapeOne, sourceFiles } from "./source-run";

const MIN = 60_000, HOUR = 60 * MIN;
/** Sources that cannot be asked "changed?" are scraped this often. */
export const TIMER_MS = HOUR;
export const BROWSER_TIMER_MS = 2 * HOUR;
/** Even a source that keeps answering "unchanged" is scraped this often, in case it reads something the probe does not see. */
export const MAX_AGE_MS = 12 * HOUR;
/** Changes from sources that change on most scrapes (live stats, vote counts) are published this often. New models and boards go at once. */
export const NOISE_MS = HOUR;
/** The build also reads side data (free tiers, plan resets, speed tiers, OpenRouter dates); it runs at least this often. */
export const MAX_BUILD_AGE_MS = 3 * HOUR;
/** After this many probes that said "changed" while the result did not, a source goes on a timer instead. */
const PROBE_MISSES = 4;

/** A source whose probe would download more than this (bodies with no validators) is probed hourly, not every run. */
export const HEAVY_PROBE_BYTES = 5e6;

export type Plan = { due: boolean; why: string; probe?: boolean; canary?: boolean };
export function planSource(s: SourceState, now: number): Plan {
  const age = now - s.at;
  if (!s.ok) {
    const every = (s.fails ?? 1) <= 4 ? 0 : HOUR;
    return { due: age >= every, why: `failed ${s.fails ?? 1}x` };
  }
  if (age >= MAX_AGE_MS) return { due: true, why: "12 h old" };
  const noisy = isNoisy(s);
  if (noisy || s.unprobeable.length || (s.probeMisses ?? 0) >= PROBE_MISSES) {
    const timer = noisy ? NOISE_MS : s.unprobeable.some((u) => u.includes("browser")) ? BROWSER_TIMER_MS : s.inputs.reduce((n, i) => n + i.bytes, 0) > 4 * HEAVY_PROBE_BYTES ? 3 * HOUR : TIMER_MS;
    return { due: age >= timer, why: noisy ? "live stats timer" : "timer", canary: !!s.canary };
  }
  if (probeBytes(s.inputs) > HEAVY_PROBE_BYTES && now - (s.probedAt ?? s.at) < HOUR) return { due: false, why: "heavy probe, hourly" };
  return { due: false, why: "probe", probe: true };
}

/** Paths whose change can alter what a source returns or how the build reads it. Anything else (the app's pages) cannot. */
export function codeRefresh(paths: string[]): { all: boolean; files: string[] } {
  const files = new Set<string>();
  for (const p of paths) {
    if (/\.test\.ts$|\/fixtures\/|\.md$|\.css$/.test(p) || /^(src\/app|src\/components|src\/onboarding|public|e2e|docs)\//.test(p)) continue;
    const m = p.match(/^scripts\/scrape\/sources\/([^/_][^/]*\.ts)$/);
    if (m) { files.add(m[1]); continue; }
    if (/^(scripts\/scrape|src)\//.test(p) || p === "package-lock.json") return { all: true, files: [] };
  }
  return { all: false, files: [...files] };
}

const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

export interface TickResult { decision: 0 | 10 | 11; reasons: string[]; scraped: string[]; changed: string[]; probed: number; unchanged: number }

export async function tick(date: string, now = Date.now(), state: CacheState = loadState()): Promise<TickResult> {
  const reasons: string[] = [], scraped: string[] = [], changed: string[] = [];
  const done = (decision: 0 | 10 | 11, extra: Partial<TickResult> = {}): TickResult => ({ decision, reasons, scraped, changed, probed: 0, unchanged: 0, ...extra });
  if (!Object.keys(state.sources).length) { reasons.push("no cache yet"); return done(11); }
  if (state.lastBuildDate !== date) { reasons.push(`new day (${date})`); return done(11); }
  let head = "";
  try { head = git("rev-parse", "HEAD"); } catch { /* not a checkout: no code check */ }
  const refreshFiles = new Set<string>();
  if (head && state.code && head !== state.code) {
    let paths: string[] | undefined;
    try { paths = git("diff", "--name-only", state.code, head).split("\n").filter(Boolean); } catch { /* old commit gone */ }
    const r = paths ? codeRefresh(paths) : { all: true, files: [] };
    if (r.all) { reasons.push(`scraper code changed (${head.slice(0, 8)})`); return done(11); }
    r.files.forEach((f) => refreshFiles.add(f));
  }
  const files = await sourceFiles();
  const known = new Set(Object.values(state.sources).map((s) => s.file));
  for (const f of files) if (!known.has(f)) refreshFiles.add(f);

  const due = new Map<string, string>(); // id -> why
  const toProbe: SourceState[] = [], canaries: SourceState[] = [];
  const fileSet = new Set(files);
  for (const s of Object.values(state.sources)) {
    if (!fileSet.has(s.file)) continue;
    if (refreshFiles.has(s.file)) { due.set(s.id, "code"); continue; }
    const p = planSource(s, now);
    if (p.probe) toProbe.push(s);
    else if (p.due) due.set(s.id, p.why);
    else if (p.canary) canaries.push(s);
  }
  let unchanged = 0;
  await Promise.all([
    ...toProbe.map(async (s) => { s.probedAt = now; if (await sourceChanged(s.inputs)) due.set(s.id, "changed upstream"); else unchanged++; }),
    // Live-stats sources: only their list, for anything new on it.
    ...canaries.map(async (s) => {
      try {
        const { src } = (await loadSources(undefined, [s.file])).find((x) => x.src.id === s.id) ?? {};
        const keys = await src?.canary?.(makeContext(s.id, () => {}));
        if (!keys) return;
        const seen = new Set(s.canary!);
        const added = keys.filter((k) => !seen.has(k));
        if (added.length) { due.set(s.id, `new on its list: ${added.slice(0, 3).join(", ")}`); reasons.push(`${s.id} lists ${added.slice(0, 3).join(", ")}`); }
      } catch { /* the hourly scrape will report a real failure */ }
    }),
  ]);

  // Scrape what is due: only those files are loaded. A file new since the last build is loaded whole (all its sources).
  const dueFiles = new Set([...due.keys()].map((id) => state.sources[id]?.file).filter(Boolean) as string[]);
  refreshFiles.forEach((f) => dueFiles.add(f));
  const list = (await loadSources(undefined, [...dueFiles])).filter(({ src, file }) => due.has(src.id) || refreshFiles.has(file) || !state.sources[src.id]);
  const lane = (id: string) => (id.startsWith("vals") || id === "programbench" ? "vals" : id);
  const active = new Map<string, number>();
  const queue = [...list].sort((a, b) => (state.sources[b.src.id]?.ms ?? 0) - (state.sources[a.src.id]?.ms ?? 0));
  let build = false, noise = false;
  const fresh: string[] = [];
  await Promise.all(Array.from({ length: Math.min(16, queue.length) }, async () => {
    while (queue.length) {
      const i = queue.findIndex((x) => (active.get(lane(x.src.id)) ?? 0) < (lane(x.src.id) === "vals" ? 3 : Infinity));
      if (i < 0) { await new Promise((r) => setTimeout(r, 25)); continue; }
      const { src, file } = queue.splice(i, 1)[0];
      active.set(lane(src.id), (active.get(lane(src.id)) ?? 0) + 1);
      try {
        const prev = state.sources[src.id];
        const why = due.get(src.id) ?? "new";
        const noisy = isNoisy(prev);
        const lines: string[] = [];
        const r = await scrapeOne(src, file, date, state, (m) => lines.push(m));
        scraped.push(src.id);
        const cur = state.sources[src.id];
        if (why === "changed upstream" && !r.changed && !r.error) cur.probeMisses = (prev?.probeMisses ?? 0) + 1;
        else if (r.changed) cur.probeMisses = 0;
        if (r.error) console.log(`[${src.id}] FAILED (${why}): ${r.error}`);
        if (r.statusChanged) { build = true; reasons.push(`${src.id} ${r.error ? "started failing" : "recovered"}`); }
        if (r.fresh.length) { build = true; fresh.push(...r.fresh.map((x) => `${src.id}: ${x}`)); }
        if (r.changed && !r.error) {
          changed.push(src.id);
          if (noisy) noise = true; else { build = true; reasons.push(`${src.id} changed`); }
          lines.forEach((l) => console.log(`[${src.id}] ${l}`));
        }
        if (!prev) { build = true; reasons.push(`${src.id} is new`); }
      } finally { active.set(lane(src.id), active.get(lane(src.id))! - 1); }
    }
  }));
  await closeBrowser();
  if (fresh.length) reasons.push(`new: ${fresh.slice(0, 8).join("; ")}${fresh.length > 8 ? ` (+${fresh.length - 8})` : ""}`);
  if (noise) state.pendingNoise = true;
  const sinceBuild = now - (state.lastBuildAt ?? 0);
  if (!build && state.pendingNoise && sinceBuild >= NOISE_MS) { build = true; reasons.push("live stats batch"); }
  if (!build && sinceBuild >= MAX_BUILD_AGE_MS) { build = true; reasons.push("3 h since the last build"); }
  return done(build ? 10 : 0, { probed: toProbe.length, unchanged });
}

declare module "./source-cache" { interface SourceState { probeMisses?: number; probedAt?: number; canary?: string[] } interface CacheState { code?: string } }

if (process.argv[1]?.endsWith("tick.ts")) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--date");
  const date = i >= 0 ? args[i + 1] : new Date().toISOString().slice(0, 10);
  const t0 = Date.now();
  const state = loadState();
  tick(date, t0, state).then((r) => {
    if (!args.includes("--dry-run")) saveState(state);
    const s = (Date.now() - t0) / 1000;
    console.log(`TICK ${r.decision === 0 ? "quiet" : r.decision === 10 ? "build" : "full"} in ${s.toFixed(1)}s: ${r.probed} probed (${r.unchanged} unchanged, ${probeStats.notModified} of ${probeStats.requests} requests 304, ${(probeStats.bytes / 1e6).toFixed(1)} MB), ${r.scraped.length} scraped${r.scraped.length ? ` [${r.scraped.join(" ")}]` : ""}, ${r.changed.length} changed${r.reasons.length ? `; ${r.reasons.join("; ")}` : ""}`);
    process.exit(r.decision);
  }, (e) => { console.error("TICK failed:", e); process.exit(1); });
}
