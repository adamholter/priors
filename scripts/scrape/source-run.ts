/**
 * Loading and running sources, shared by the build (build.ts) and the quick check that decides whether a build is
 * needed (tick.ts). Each run is recorded (fetch-record.ts) and stored (source-cache.ts).
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ScrapeResult, Source } from "../../src/data/types";
import { recording } from "./fetch-record";
import { makeContext, saveRaw } from "./harness";
import { recordScrape, type CacheState } from "./source-cache";

export const SOURCES_DIR = path.resolve(__dirname, "sources");

export async function sourceFiles(): Promise<string[]> {
  return (await readdir(SOURCES_DIR)).filter((f) => /\.ts$/.test(f) && !f.startsWith("_") && !f.endsWith(".test.ts")).sort();
}

/** Every Source in `files` (all files by default), with the file it came from. `only` keeps ids, or files' default ids. */
export async function loadSources(only?: string[], files?: string[]): Promise<{ src: Source; file: string }[]> {
  const out: { src: Source; file: string }[] = [];
  for (const f of files ?? await sourceFiles()) {
    const mod = await import(path.join(SOURCES_DIR, f));
    const src: Source = mod.default ?? mod.source;
    if (!src?.id) { console.warn(`skip ${f}: no default Source export`); continue; }
    // A file may export `sources`, one Source per board it reads (`sources/boards.ts`): those run instead of the default,
    // each under its own id, and `--only <default id>` selects them all.
    const list: Source[] = Array.isArray(mod.sources) ? mod.sources : [src];
    for (const s of list) if (!only || only.includes(s.id) || only.includes(src.id)) out.push({ src: s, file: f });
  }
  return out;
}

/** The checks every result passes before it counts; a result that fails one is a failed run. */
export function validate(r: ScrapeResult) {
  const ids = new Set(r.benchmarks.map((b) => b.id));
  if (!ids.size || !r.rows.length) throw new Error("source returned no benchmarks or rows");
  for (const b of r.benchmarks) if (!r.rows.some((row) => row.benchmarkId === b.id)) throw new Error(`benchmark ${b.id} returned no rows`);
  for (const row of r.rows) if (!ids.has(row.benchmarkId) || !Number.isFinite(row.value)) throw new Error(`invalid row for ${row.benchmarkId}`);
}

export interface SourceRunOut { result?: ScrapeResult; error?: string; rawPath: string; started: string; ms: number; changed: boolean; statusChanged: boolean; fresh: string[] }

/** Scrapes one source, validates it, saves its raw files and records it in `state`. Never throws. */
export async function scrapeOne(src: Source, file: string, date: string, state: CacheState, log = makeContext(src.id).log): Promise<SourceRunOut> {
  const started = new Date().toISOString(), t0 = Date.now();
  const ctx = makeContext(src.id, log);
  let rawPath = "", result: ScrapeResult | undefined, error: string | undefined;
  const { rec } = await recording(async () => {
    try {
      const r = await src.scrape(ctx);
      rawPath = await saveRaw(src.id, date, r.raw);
      validate(r);
      result = r;
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
  });
  const ms = Date.now() - t0;
  const rec2 = recordScrape(state, src.id, file, { result, error, inputs: [...rec.inputs.values()], unprobeable: [...rec.unprobeable], ms, at: t0 });
  // A source with a cheap list check (Source.canary) records the list it was scraped against.
  if (src.canary && result) {
    try { state.sources[src.id].canary = await src.canary(makeContext(src.id, () => {})); } catch { /* checked again next run */ }
  }
  return { result, error, rawPath, started, ms, ...rec2 };
}
