/**
 * What every source returned last time and what it read to get there, kept outside the checkout (the scrape checkout is
 * reset to origin/main when the code moves). The scheduled job (job.ts) scrapes a source again only when the publisher
 * says something it read changed (probe.ts) or its turn comes round; the build reads everything else from here.
 *   <dir>/state.json            one entry per source: when, ok or failed, result hash, inputs, how it is checked
 *   <dir>/results/<id>.json.gz  the last good ScrapeResult, without `raw`
 * Directory: PRIORS_SOURCE_CACHE, else ~/priors/scrape-cache.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ScrapeResult } from "../../src/data/types";
import { sha, type Input } from "./fetch-record";

/** How often a source is checked: every run, every sweep, with the slow sweep, or with the rare heavy one. */
export type Lane = "fast" | "sweep" | "slow" | "heavy";

export interface SourceState {
  id: string;
  /** File under scripts/scrape/sources that exports it. */
  file: string;
  /** Last scrape (ms). */
  at: number;
  ok: boolean;
  error?: string;
  /** Hash of the last good result (stableResultHash). */
  hash?: string;
  /** What the last scrape read. */
  inputs: Input[];
  /** Addresses asked instead of `inputs` (Source.watch): a cheap signal for a source that is costly to read. */
  watching?: Input[];
  /** Why its inputs cannot be asked again (credentials, a POST, a local file, addresses that change every run). Empty = askable. */
  unprobeable: string[];
  /** Its results move on every scrape (Source.live): scraped with each routine batch, not when it changes. */
  live?: boolean;
  /** How long the last scrape took (ms). */
  ms: number;
  /** Consecutive failed scrapes, and when the streak began (ms). */
  fails?: number;
  failingSince?: number;
  /** Last time it was confirmed unchanged, or scraped (ms). */
  checkedAt?: number;
  /** Smoothed time one check takes (ms): decides its lane. */
  checkMs?: number;
  /** "fast" once it has answered quickly twice running in a trial; anything else is worked out from `checkMs` (schedule.ts). */
  lane?: Lane;
  /** Consecutive checks that did not finish inside its lane's deadline. */
  late?: number;
  /** Trials for the fast lane: quick answers in a row, when it was last tried, and when it may be tried again (ms). */
  quick?: number;
  triedAt?: number;
  trialAfter?: number;
  /** Probes that said "changed" while the scrape after them returned the same result. Two of these and it is checked by scraping. */
  probeMisses?: number;
  /** When it last reached two of those, and how many times it has: each time, the wait before it is asked again doubles (schedule.ts `steady`). */
  missAt?: number;
  relapses?: number;
  /** A scrape found a change no probe had seen (the audit): its probes are not trusted again until its code changes. */
  distrust?: boolean;
  /** Its last scrape read only addresses that are asked again, with plain requests: a scrape that follows a probe then needs nothing more from the site (source-run.ts `replayFrom`). */
  replayable?: boolean;
  /** Last scrape that read everything from the site (ms): one that read the probe's answers does not count toward the audit. */
  realAt?: number;
  /** A read that lost benchmarks or most of its rows, waiting for a later read to agree before it replaces the result (`recordScrape`). */
  held?: { hash: string; at: number; lost: string[] };
  /** Its watched address changed but the result has not yet (a publisher's deploy lagging its repository): sweeps left to scrape it again. */
  dirty?: number;
  /** Last scrape nobody asked for (the audit), ms. */
  auditAt?: number;
  /** Hash of the code this source runs (bundle.mjs): a change scrapes it again. */
  code?: string;
}

/** Side data the build reads that is not a benchmark (free tiers, plan resets, speed tiers, OpenRouter's listing dates). */
export interface SideState {
  at: number;
  ok: boolean;
  error?: string;
}

export interface CacheState {
  version: 2;
  sources: Record<string, SourceState>;
  sides?: Record<string, SideState>;
  lastBuildAt?: number;
  lastBuildDate?: string;
  /** Last publish to the live branch, and the last of each kind of round (ms). */
  lastPublishAt?: number;
  lastRoutineAt?: number;
  lastUrgentAt?: number;
  lastSweepAt?: number;
  lastSlowAt?: number;
  lastHeavyAt?: number;
  lastHouseAt?: number;
  /** Files under sources/ that export no source, with the code hash they had when that was found. */
  noSource?: Record<string, string>;
  /** Sources changed since the last publish, waiting for the next routine batch. */
  pending?: string[];
  /** Why a publish is wanted before the next routine batch (new models on a board), waiting only for the gap since the last one. */
  urgent?: string[];
  /** Hash of the build's code at the last build: a change builds again. */
  buildCode?: string;
  /** The live branch as this machine last published it (`sha`, and when), the commit the site was last pointed at, and when that was last confirmed. */
  live?: { sha: string; pointed?: string; confirmedAt?: number; published?: string };
  /** What a visitor would find missing from the last published snapshot (../ops/chart-gaps.ts); empty when nothing is. */
  gaps?: string[];
  /** The mix library and intro cards, built on another machine (extras.ts): what the last one was built for, when one was asked for and collected. */
  extras?: {
    signature?: string;
    wanted?: string;
    requestedAt?: number;
    collectedAt?: number;
    publishedAt?: number;
    failedAt?: number;
  };
}

const zlib = () => process.getBuiltinModule("node:zlib") as typeof import("node:zlib");
export const cacheDir = () => process.env.PRIORS_SOURCE_CACHE ?? path.join(os.homedir(), "priors", "scrape-cache");
const statePath = () => path.join(cacheDir(), "state.json");
const resultPath = (id: string) => path.join(cacheDir(), "results", `${id.replace(/[^a-z0-9._-]/gi, "_")}.json.gz`);

export function atomicWrite(file: string, data: string | Buffer) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

export function loadState(): CacheState {
  try {
    const s = JSON.parse(readFileSync(statePath(), "utf8")) as
      CacheState | { version: 1; sources: Record<string, SourceState> };
    if (s.version === 2 && s.sources) return s;
    // The first cache format: results and inputs carry over, the scheduling fields start again.
    if (s.version === 1 && s.sources)
      return {
        version: 2,
        sources: Object.fromEntries(
          Object.entries(s.sources).map(([id, x]) => [
            id,
            {
              id: x.id,
              file: x.file,
              at: x.at,
              ok: x.ok,
              error: x.error,
              hash: x.hash,
              inputs: x.inputs ?? [],
              unprobeable: x.unprobeable ?? [],
              ms: x.ms ?? 0,
              fails: x.fails,
              failingSince: x.failingSince,
            },
          ]),
        ),
      };
  } catch {
    /* first run or unreadable: start over, everything gets scraped */
  }
  return { version: 2, sources: {} };
}
export const saveState = (s: CacheState) => atomicWrite(statePath(), JSON.stringify(s));

export function loadResult(id: string): ScrapeResult | undefined {
  const p = resultPath(id);
  if (!existsSync(p)) return undefined;
  try {
    return { ...(JSON.parse(zlib().gunzipSync(readFileSync(p)).toString("utf8")) as ScrapeResult), raw: {} };
  } catch {
    return undefined;
  }
}
export function saveResult(id: string, r: ScrapeResult) {
  const { raw: _raw, ...rest } = r;
  void _raw;
  atomicWrite(resultPath(id), zlib().gzipSync(JSON.stringify(rest), { level: 4 }));
}
/** A small JSON file beside the state (side data, model first-seen dates). */
export function readJson<T>(name: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path.join(cacheDir(), name), "utf8")) as T;
  } catch {
    return undefined;
  }
}
export const writeJson = (name: string, value: unknown) =>
  atomicWrite(path.join(cacheDir(), name), JSON.stringify(value));

/** Everything in a result that reaches the snapshot or the job's notifications. Notes and raw files only reach the log. */
export function stableResultHash(r: ScrapeResult): string {
  return sha(
    JSON.stringify([
      r.benchmarks,
      r.rows,
      r.series ?? [],
      r.modelMeta ?? [],
      r.modelFlags ?? [],
      r.discoveries ?? [],
      ...(r.scoreCurves ? [r.scoreCurves] : []),
    ]),
  );
}

/** What a scrape added that its source did not have before: model labels, benchmarks, and things it announced. */
export interface Fresh {
  labels: { label: string; labHint?: string }[];
  benchmarks: string[];
  discoveries: string[];
}
export function freshIn(before: ScrapeResult | undefined, after: ScrapeResult): Fresh {
  const out: Fresh = { labels: [], benchmarks: [], discoveries: [] };
  if (!before) return out;
  const labels = new Set([
    ...before.rows.map((r) => r.modelLabel.toLowerCase()),
    ...(before.modelMeta ?? []).map((m) => m.modelLabel.toLowerCase()),
  ]);
  const benches = new Set(before.benchmarks.map((b) => b.id)),
    said = new Set(before.discoveries ?? []);
  for (const b of after.benchmarks) if (!benches.has(b.id)) out.benchmarks.push(b.id);
  const seen = new Set<string>();
  for (const r of [...after.rows, ...(after.modelMeta ?? [])]) {
    const k = r.modelLabel.toLowerCase();
    if (labels.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.labels.push({ label: r.modelLabel, ...(r.labHint ? { labHint: r.labHint } : {}) });
  }
  for (const d of after.discoveries ?? []) if (!said.has(d)) out.discoveries.push(d);
  return out;
}
export const isFresh = (f: Fresh) => f.labels.length + f.benchmarks.length + f.discoveries.length > 0;

/** How long a result that lost benchmarks waits for a later read to agree (ms). */
export const HOLD_MS = 3_600_000;
/** Records one scrape. Returns whether the result differs from the cached one, and what is new in it. */
export function recordScrape(
  state: CacheState,
  id: string,
  file: string,
  run: {
    result?: ScrapeResult;
    error?: string;
    inputs: Input[];
    watching?: Input[];
    unprobeable: string[];
    live?: boolean;
    ms: number;
    at: number;
    code?: string;
    /** It read answers this run already had. */ replayed?: boolean;
    replayable?: boolean;
  },
): { changed: boolean; statusChanged: boolean; fresh: Fresh; held?: string[] } {
  const prev = state.sources[id];
  const none: Fresh = { labels: [], benchmarks: [], discoveries: [] };
  // Addresses that differ from last time's although the result did not (a cache-buster, a dated path): asking the old ones
  // again proves nothing. Not when an address it read both times changed (a page that now names other files: asking that
  // page says so), and not when other code read it (the code chose other addresses).
  const unprobeable = [...run.unprobeable];
  if (
    run.result &&
    prev?.ok &&
    prev.inputs.length &&
    run.inputs.length &&
    !run.watching?.length &&
    (!run.code || run.code === prev.code)
  ) {
    const before = new Map(prev.inputs.map((i) => [i.url, i.hash]));
    const added = run.inputs.some((i) => !before.has(i.url)),
      announced = run.inputs.some((i) => before.has(i.url) && before.get(i.url) !== i.hash);
    if (added && !announced && prev.hash === stableResultHash(run.result))
      unprobeable.push("its addresses change between runs");
  }
  if (!run.inputs.length && !run.watching?.length && !unprobeable.length)
    unprobeable.push("read nothing over plain HTTP");
  // What a scrape does not decide stays: how the source is scheduled and how far its probes are trusted.
  // How far its probes are trusted was learned about the code that read it then: other code (a new noise pattern, another address) starts clean.
  const trust =
    prev && (!run.code || run.code === prev.code)
      ? { probeMisses: prev.probeMisses, missAt: prev.missAt, relapses: prev.relapses, distrust: prev.distrust }
      : {};
  const keep = prev
    ? {
        checkMs: prev.checkMs,
        lane: prev.lane,
        late: prev.late,
        quick: prev.quick,
        triedAt: prev.triedAt,
        trialAfter: prev.trialAfter,
        ...trust,
        dirty: prev.dirty,
        auditAt: prev.auditAt,
        realAt: prev.realAt,
        replayable: prev.replayable,
      }
    : {};
  // How long a scrape takes, and when the site was last read in full, come from scrapes that asked the site for everything.
  const ms = run.replayed ? (prev?.ms ?? run.ms) : run.ms,
    realAt = run.replayed ? (prev?.realAt ?? prev?.at) : run.at;
  if (run.error || !run.result) {
    state.sources[id] = {
      ...(prev ?? { id, file, inputs: [], unprobeable: [] }),
      ...keep,
      id,
      file,
      at: run.at,
      ok: false,
      error: run.error,
      ms,
      checkedAt: run.at,
      code: run.code ?? prev?.code,
      fails: (prev?.ok === false ? (prev.fails ?? 1) : 0) + 1,
      failingSince: prev?.ok === false ? (prev.failingSince ?? run.at) : run.at,
    };
    return { changed: !!prev?.ok, statusChanged: prev?.ok !== false, fresh: none };
  }
  const hash = stableResultHash(run.result);
  const changed = !prev?.ok || prev.hash !== hash;
  const before = changed && prev ? loadResult(id) : undefined;
  // A read that lost benchmarks, or most of its rows, is more often a publisher answering badly for a moment (a rate limit
  // a scraper tolerated, half a page) than a real removal. The last result stays, and the source is read again with the
  // next sweep; the smaller result is taken once a read at least an hour later still gives it. Code that changed is believed at once.
  if (before && (!run.code || run.code === prev?.code)) {
    const now = new Set(run.result.benchmarks.map((b) => b.id));
    const lost = before.benchmarks.filter((b) => !now.has(b.id)).map((b) => b.id);
    if (!lost.length && run.result.rows.length < 0.6 * before.rows.length)
      lost.push(`${before.rows.length - run.result.rows.length} of ${before.rows.length} rows`);
    const held = prev!.held?.hash === hash ? prev!.held : { hash, at: run.at, lost };
    if (lost.length && run.at - held.at < HOLD_MS) {
      state.sources[id] = {
        ...prev!,
        ok: true,
        error: undefined,
        fails: undefined,
        failingSince: undefined,
        inputs: run.inputs,
        ...(run.watching?.length ? { watching: run.watching } : {}),
        held,
        dirty: 1,
        checkedAt: run.at,
      };
      return { changed: !prev!.ok, statusChanged: !prev!.ok, fresh: none, held: lost };
    }
  }
  const fresh = before ? freshIn(before, run.result) : none;
  if (changed || !existsSync(resultPath(id))) saveResult(id, run.result);
  state.sources[id] = {
    ...keep,
    id,
    file,
    at: run.at,
    ok: true,
    hash,
    inputs: run.inputs,
    ...(run.watching?.length ? { watching: run.watching } : {}),
    unprobeable: [...new Set(unprobeable)],
    ...(run.live ? { live: true } : {}),
    ms,
    checkedAt: run.at,
    code: run.code ?? prev?.code,
    realAt,
    replayable: !!run.replayable && !unprobeable.length,
  };
  return { changed, statusChanged: prev?.ok === false, fresh };
}
