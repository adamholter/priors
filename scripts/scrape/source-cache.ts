/**
 * What every source returned last time and what it read to get there, kept outside the checkout (the scrape checkout is
 * reset to origin/main every run). The scheduled job scrapes a source again only when the publisher says something it
 * read changed (probe.ts) or its timer runs out; the build reads everything else from here.
 *   <dir>/state.json            one entry per source: when, ok or failed, result hash, inputs, recent changes
 *   <dir>/results/<id>.json.gz  the last good ScrapeResult, without `raw`
 * Directory: PRIORS_SOURCE_CACHE, else ~/priors/scrape-cache.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { ScrapeResult } from "../../src/data/types";
import { sha, type Input } from "./fetch-record";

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
  /** What the last scrape read; empty when it cannot be asked again. */
  inputs: Input[];
  /** Why it cannot be asked again (browser, credentials, POST, local file, URLs that change every run). Empty = probeable. */
  unprobeable: string[];
  /** Whether each of the last scrapes changed the result, newest last. */
  history: boolean[];
  ms: number;
  /** Consecutive failed scrapes, and when the streak began (ms). */
  fails?: number;
  failingSince?: number;
}
export interface CacheState { version: 1; sources: Record<string, SourceState>; lastBuildAt?: number; lastBuildDate?: string; lastTouchAt?: number; lastWarmAt?: number; pendingNoise?: boolean }

export const cacheDir = () => process.env.PRIORS_SOURCE_CACHE ?? path.join(os.homedir(), "priors", "scrape-cache");
const statePath = () => path.join(cacheDir(), "state.json");
const resultPath = (id: string) => path.join(cacheDir(), "results", `${id.replace(/[^a-z0-9._-]/gi, "_")}.json.gz`);

function atomicWrite(file: string, data: string | Buffer) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

export function loadState(): CacheState {
  try {
    const s = JSON.parse(readFileSync(statePath(), "utf8")) as CacheState;
    if (s.version === 1 && s.sources) return s;
  } catch { /* first run or unreadable: start over, everything gets scraped */ }
  return { version: 1, sources: {} };
}
export const saveState = (s: CacheState) => atomicWrite(statePath(), JSON.stringify(s));

export function loadResult(id: string): ScrapeResult | undefined {
  const p = resultPath(id);
  if (!existsSync(p)) return undefined;
  try { return { ...(JSON.parse(gunzipSync(readFileSync(p)).toString("utf8")) as ScrapeResult), raw: {} }; } catch { return undefined; }
}
export function saveResult(id: string, r: ScrapeResult) {
  const { raw: _raw, ...rest } = r;
  void _raw;
  atomicWrite(resultPath(id), gzipSync(JSON.stringify(rest)));
}

/** Everything in a result that reaches the snapshot or the job's notifications. Notes and raw files only reach the log. */
export function stableResultHash(r: ScrapeResult): string {
  return sha(JSON.stringify([r.benchmarks, r.rows, r.series ?? [], r.modelMeta ?? [], r.modelFlags ?? [], r.discoveries ?? []]));
}

/** Model labels and benchmark ids a result has that `before` did not: a model or board that just appeared. */
export function newItems(before: ScrapeResult | undefined, after: ScrapeResult): string[] {
  if (!before) return [];
  const labels = new Set([...before.rows.map((r) => r.modelLabel.toLowerCase()), ...(before.modelMeta ?? []).map((m) => m.modelLabel.toLowerCase())]);
  const benches = new Set(before.benchmarks.map((b) => b.id));
  const out = new Set<string>();
  for (const b of after.benchmarks) if (!benches.has(b.id)) out.add(`benchmark ${b.id}`);
  for (const r of after.rows) if (!labels.has(r.modelLabel.toLowerCase())) out.add(`model "${r.modelLabel}"`);
  for (const m of after.modelMeta ?? []) if (!labels.has(m.modelLabel.toLowerCase())) out.add(`model "${m.modelLabel}"`);
  return [...out];
}

const HISTORY = 12;
/** A source whose result changes on most scrapes (live stats, vote counts): its changes wait for the next batch. */
export const isNoisy = (s: SourceState | undefined) => !!s && s.history.length >= 6 && s.history.slice(-HISTORY).filter(Boolean).length >= Math.ceil(0.6 * Math.min(HISTORY, s.history.length));

/** Records one scrape. Returns whether the result differs from the cached one, and what is new in it. */
export function recordScrape(state: CacheState, id: string, file: string, run: { result?: ScrapeResult; error?: string; inputs: Input[]; unprobeable: string[]; ms: number; at: number }): { changed: boolean; statusChanged: boolean; fresh: string[] } {
  const prev = state.sources[id];
  // URLs that differ from last time's although the result did not (a cache-buster, a dated path): asking the old ones again proves nothing.
  const unprobeable = [...run.unprobeable];
  if (run.result && prev?.ok && prev.inputs.length && run.inputs.length) {
    const before = new Set(prev.inputs.map((i) => i.url));
    if (run.inputs.some((i) => !before.has(i.url)) && prev.hash === stableResultHash(run.result)) unprobeable.push("its URLs change between runs");
  }
  if (!run.inputs.length && !unprobeable.length) unprobeable.push("read nothing over plain HTTP");
  if (run.error || !run.result) {
    state.sources[id] = { ...(prev ?? { id, file, history: [], inputs: [], unprobeable: [] }), id, file, at: run.at, ok: false, error: run.error, ms: run.ms, fails: (prev?.ok === false ? prev.fails ?? 1 : 0) + 1, failingSince: prev?.ok === false ? prev.failingSince ?? run.at : run.at };
    return { changed: !!prev?.ok, statusChanged: prev?.ok !== false, fresh: [] };
  }
  const hash = stableResultHash(run.result);
  const changed = !prev?.ok || prev.hash !== hash;
  const fresh = changed && prev?.ok ? newItems(loadResult(id), run.result) : [];
  saveResult(id, run.result);
  state.sources[id] = { id, file, at: run.at, ok: true, hash, inputs: run.inputs, unprobeable: [...new Set(unprobeable)], history: [...(prev?.history ?? []), changed].slice(-HISTORY), ms: run.ms };
  return { changed, statusChanged: prev?.ok === false, fresh };
}
