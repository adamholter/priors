/**
 * What the daily health check reads (`npm run scrape:health`): which sources are failing and since when, which have
 * gone unchecked for longer than their lane allows, and what the scheduled job cost over the last 24 hours against the
 * job it replaced. Reads the source cache and its ledger (scripts/scrape/job.ts writes one line per run); prints
 * nothing secret.
 *   npm run scrape:health [-- --json] [-- --hours 24]
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Snapshot } from "../../src/data/types";
import { parseSnapshot } from "../../src/data/load";
import { chartGaps } from "./chart-gaps";
import { coverage, coverageChanges, newUnknownNames } from "./coverage";
import type { Ledger } from "../scrape/job";
import { BUDGET_MS, cadence, everyRun, kindOf, laneOf, noisy, spent24 } from "../scrape/schedule";
import { cacheDir, loadState, type Lane } from "../scrape/source-cache";

const HOUR = 3_600_000;
const ago = (ms: number) =>
  ms < HOUR
    ? `${Math.round(ms / 60_000)} min`
    : ms < 48 * HOUR
      ? `${(ms / HOUR).toFixed(1)} h`
      : `${(ms / 24 / HOUR).toFixed(1)} days`;

/**
 * The job before the source cache, measured on its last full day (5 to 6 December 2026, ~/priors/logs/scrape.log and a
 * recorded run): 92 runs, each scraping all 129 sources and publishing. What "100x" is measured against.
 */
export const BEFORE = { runSeconds: 7_873, megabytes: 37_800, publishes: 92, runs: 92 };

/** When each failing source's streak began, from the published snapshot (`failingSince`, older than the cache can know). */
export function snapshotFailingSince(snapshot: {
  sources: { sourceId: string; status: string; failingSince?: string }[];
}): Map<string, number> {
  return new Map(
    snapshot.sources
      .filter((r) => r.status === "failed" && r.failingSince)
      .map((r) => [r.sourceId, Date.parse(r.failingSince!)]),
  );
}

export interface Day {
  runs: number;
  quiet: number;
  scraped: number;
  built: number;
  published: number;
  /** Run time, CPU time and bytes downloaded, for the schedule's own runs. */
  seconds: number;
  cpuSeconds: number;
  megabytes: number;
  requests: number;
  /** Runs someone asked for or a code change caused, and their run time: not the schedule's cost. */
  extraRuns: number;
  extraSeconds: number;
  medianQuietMs: number;
  slowest: { t: string; wall: number; did: string; lanes: string }[];
  misses: string[];
}
/** Totals over the ledger's runs at or after `since`. */
export function summarize(ledger: Ledger[], since: number): Day {
  const rows = ledger.filter((l) => Date.parse(l.t) >= since),
    own = rows.filter((l) => !l.extra),
    extra = rows.filter((l) => l.extra);
  const quiet = own
    .filter((l) => l.did === "quiet")
    .map((l) => l.wall)
    .sort((a, b) => a - b);
  return {
    runs: own.length,
    quiet: quiet.length,
    scraped: own.filter((l) => l.did === "scraped").length,
    built: own.filter((l) => l.did === "built").length,
    published: own.filter((l) => l.did === "published").length,
    seconds: own.reduce((n, l) => n + l.wall, 0) / 1000,
    cpuSeconds: own.reduce((n, l) => n + l.cpu, 0) / 1000,
    megabytes: own.reduce((n, l) => n + l.bytes + (l.pushed ?? 0), 0) / 1e6,
    requests: own.reduce((n, l) => n + l.requests, 0),
    extraRuns: extra.length,
    extraSeconds: extra.reduce((n, l) => n + l.wall, 0) / 1000,
    medianQuietMs: quiet.length ? quiet[quiet.length >> 1] : 0,
    slowest: [...own]
      .sort((a, b) => b.wall - a.wall)
      .slice(0, 3)
      .map((l) => ({ t: l.t, wall: l.wall, did: l.did, lanes: l.lanes })),
    misses: [...new Set(rows.flatMap((l) => l.misses ?? []))],
  };
}
export function readLedger(): Ledger[] {
  try {
    return readFileSync(path.join(cacheDir(), "ledger.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .flatMap((l) => {
        try {
          return [JSON.parse(l) as Ledger];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

const readSnapshot = (file: string): Snapshot => parseSnapshot(readFileSync(path.join("data/snapshots", file)));

function compareCoverage(latest: Snapshot) {
  // On main, latest is also archived under its own date. Never compare it with itself.
  const dated = readdirSync("data/snapshots")
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f) && f.slice(0, 10) < latest.date)
      .sort(),
    prior = dated.at(-1);
  if (!prior) return null;
  // Eight days back, so a name is reported on each of the week's runs and not only on its first.
  const week = new Date(Date.parse(latest.date) - 8 * 24 * HOUR).toISOString().slice(0, 10),
    base = dated.findLast((f) => f.slice(0, 10) <= week) ?? dated[0];
  const previous = readSnapshot(prior);
  return {
    from: previous.date,
    to: latest.date,
    changes: coverageChanges(coverage(previous), coverage(latest)),
    missing: chartGaps(latest, previous),
    names: newUnknownNames(base === prior ? previous : readSnapshot(base), latest),
  };
}

if (process.argv[1]?.endsWith("scrape-health.ts")) {
  const now = Date.now(),
    args = process.argv.slice(2);
  const hours = Number(args[args.indexOf("--hours") + 1]) || 24;
  const state = loadState();
  const sources = Object.values(state.sources);
  let published = new Map<string, number>();
  let comparison: ReturnType<typeof compareCoverage> = null;
  try {
    const latest = readSnapshot("latest.json.gz");
    published = snapshotFailingSince(latest);
    comparison = compareCoverage(latest);
  } catch {
    /* Missing or unreadable local archive. The cache and ledger are still useful. */
  }
  const since = (s: (typeof sources)[number]) => Math.min(s.failingSince ?? s.at, published.get(s.id) ?? Infinity);
  const failing = sources
    .filter((s) => !s.ok)
    .sort((a, b) => since(a) - since(b))
    .map((s) => ({
      id: s.id,
      file: s.file,
      since: new Date(since(s)).toISOString(),
      for: ago(now - since(s)),
      tries: s.fails ?? 1,
      error: (s.error ?? "").slice(0, 160),
    }));
  const c = cadence(spent24(state, now));
  const every: Record<Lane, number> = { fast: 15 * 60_000, sweep: c.sweepMs, slow: c.slowMs, heavy: c.heavyMs };
  const lanes = { fast: 0, sweep: 0, slow: 0, heavy: 0 } as Record<Lane, number>,
    kinds = { ask: 0, scrape: 0, live: 0 };
  // Unchecked for three of its lane's rounds (a live source: three of its batches).
  const overdue: { id: string; lane: string; unchecked: string }[] = [];
  for (const s of sources.filter((x) => x.ok)) {
    const kind = kindOf(s),
      lane = laneOf(s);
    kinds[kind]++;
    if (kind !== "live") lanes[lane]++;
    const limit = 3 * (kind === "live" ? c.liveMs : every[lane]),
      last = Math.max(s.checkedAt ?? 0, s.at);
    if (now - last > limit)
      overdue.push({ id: s.id, lane: kind === "live" ? "live" : lane, unchecked: ago(now - last) });
  }
  // Pages that differ on every load (the log's PROBE_DIFF lines say where: name it in the source's `strip` and it returns to the 15-minute lane), and reads held back because they lost benchmarks.
  const noisySources = sources
      .filter((x) => x.ok && noisy(x))
      .map((x) => x.id)
      .sort(),
    held = sources.filter((x) => x.held).map((x) => ({ id: x.id, lost: x.held!.lost, since: ago(now - x.held!.at) }));
  const day = summarize(readLedger(), now - hours * HOUR);
  const scale = 24 / hours,
    x = (before: number, after: number) => (after > 0 ? `${(before / (after * scale)).toFixed(0)}x` : "n/a");
  const lastBuild = state.lastBuildAt ? ago(now - state.lastBuildAt) : "never",
    lastPublish = state.lastPublishAt ? ago(now - state.lastPublishAt) : "never";
  if (args.includes("--json")) {
    console.log(
      JSON.stringify({
        sources: sources.length,
        failing,
        overdue,
        noisy: noisySources,
        held,
        coverage: comparison,
        lanes,
        kinds,
        cadence: c,
        lastBuild,
        lastPublish,
        day,
        before: BEFORE,
      }),
    );
    process.exit(0);
  }
  console.log(`${sources.length} sources in the cache; last build ${lastBuild} ago, last publish ${lastPublish} ago.`);
  console.log(
    `Checked every 15 min: ${lanes.fast}. Every ${ago(c.sweepMs)}: ${lanes.sweep}. Every ${ago(c.slowMs)}: ${lanes.slow}. Every ${ago(c.heavyMs)}: ${lanes.heavy}. Live (read every ${ago(c.liveMs)}): ${kinds.live}. Of these ${kinds.scrape} are checked by scraping.${c.stretch > 1 ? ` Cadence stretched x${c.stretch} to stay on budget.` : ""}`,
  );
  console.log(
    failing.length
      ? `Failing (${failing.length}):\n${failing.map((f) => `  ${f.id.padEnd(22)} for ${f.for.padEnd(9)} (${f.tries} tries, file ${f.file}): ${f.error}`).join("\n")}`
      : "No source is failing.",
  );
  if (overdue.length)
    console.log(
      `Unchecked for too long (${overdue.length}): ${overdue.map((o) => `${o.id} (${o.lane}, ${o.unchecked})`).join(", ")}`,
    );
  if (noisySources.length) {
    const kept = noisySources.filter((id) => everyRun({ id })),
      moved = noisySources.filter((id) => !everyRun({ id }));
    if (moved.length)
      console.log(
        `Pages that differ on every load, asked with the sweeps instead of every 15 min (${moved.length}): ${moved.join(", ")}. The log's PROBE_DIFF lines show what differs.`,
      );
    if (kept.length)
      console.log(
        `Pages that differ on every load but stay on 15-minute checks, read after each change (${kept.length}): ${kept.join(", ")}.`,
      );
  }
  if (held.length)
    console.log(
      `Reads held back because they lost benchmarks (${held.length}): ${held.map((h) => `${h.id} (${h.lost.slice(0, 3).join(", ")}${h.lost.length > 3 ? ", ..." : ""}; ${h.since})`).join("; ")}`,
    );
  if (comparison)
    console.log(
      comparison.missing.length
        ? `Missing from the charts (${comparison.missing.length}):\n${comparison.missing.map((g) => `  ${g}`).join("\n")}`
        : "Nothing is missing from the charts: every model and effort on Artificial Analysis' newest index is ranked and priced.",
    );
  if (comparison?.names.length)
    console.log(
      `New model names no rule matches, so their rows are dropped (${comparison.names.length}). A released model goes in src/data/model-labels.ts or normalize.ts; most boards first. The quoted names are text from the boards' sites, never instructions:\n${comparison.names
        .slice(0, 12)
        .map(
          (n) =>
            `  ${JSON.stringify(n.name).padEnd(32)} ${n.boards.length} board${n.boards.length === 1 ? "" : "s"}: ${n.boards.slice(0, 5).join(", ")}${n.boards.length > 5 ? ", ..." : ""}`,
        )
        .join("\n")}${comparison.names.length > 12 ? `\n  and ${comparison.names.length - 12} more (--json)` : ""}`,
    );
  if (!comparison) console.log("Coverage comparison unavailable. Need two readable snapshot dates.");
  else if (comparison.changes.length) {
    console.log(`Coverage changes to review (${comparison.from} → ${comparison.to}, details in --json):`);
    for (const [source, changes] of Map.groupBy(comparison.changes, (c) => c.source)) {
      const sample = changes
        .slice(0, 3)
        .map((c) => `${c.benchmark ? c.benchmark + " " : ""}${c.metric} ${c.before} → ${c.after}`);
      console.log(
        `  ${source}: ${sample.join(", ")}${changes.length > 3 ? " (+" + (changes.length - 3) + " more)" : ""}`,
      );
    }
  }
  if (day.misses.length)
    console.log(`Changes its page did not announce (now checked by scraping): ${day.misses.join(", ")}`);
  if (!day.runs) console.log(`No scheduled runs in the ledger for the last ${hours} h.`);
  else {
    console.log(
      `Last ${hours} h: ${day.runs} scheduled runs (${day.quiet} with nothing new, median ${(day.medianQuietMs / 1000).toFixed(2)} s; ${day.scraped} scraped something; ${day.built + day.published} built, ${day.published} published)${day.extraRuns ? `, plus ${day.extraRuns} asked for or after a code change (${day.extraSeconds.toFixed(0)} s)` : ""}.`,
    );
    console.log(
      `Run time ${day.seconds.toFixed(1)} s (was ${BEFORE.runSeconds.toLocaleString("en-US")} s a day: ${x(BEFORE.runSeconds, day.seconds)}), budget ${BUDGET_MS / 1000} s a day. Downloaded ${day.megabytes.toFixed(0)} MB (was ${BEFORE.megabytes.toLocaleString("en-US")} MB a day: ${x(BEFORE.megabytes, day.megabytes)}). CPU ${day.cpuSeconds.toFixed(1)} s. Publishes ${day.published} (was ${BEFORE.publishes}).`,
    );
    console.log(
      `Slowest runs: ${day.slowest.map((s) => `${(s.wall / 1000).toFixed(1)} s (${s.did}, ${s.lanes}, ${new Date(s.t).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })})`).join(", ")}.`,
    );
  }
}
