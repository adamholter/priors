/**
 * Loading and running sources, shared by the build (build.ts) and the scheduled job (job.ts). Each run is recorded
 * (fetch-record.ts) and stored (source-cache.ts).
 */
import { readFileSync, readdirSync, unlinkSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ScrapeResult, Source } from "../../src/data/types";
import {
  bodyFile,
  bodyHash,
  firstDifference,
  inputKey,
  recording,
  type Input,
  type Recording,
  type Replayed,
} from "./fetch-record";
import { makeContext, saveRaw } from "./harness";
import type { ProbeResult } from "./probe";
import { cacheDir, recordScrape, type CacheState, type Fresh, type SourceState } from "./source-cache";
import { unseal } from "./sealed";

/** In the job's bundle (bundle.mjs) every source file is a lazily loaded chunk listed here; from a checkout they are read from disk. */
declare global {
  var __PRIORS_SOURCES__: Record<string, () => Promise<unknown>> | undefined;
  var __PRIORS_CODE__: { sources: Record<string, string>; build: string; core?: string } | undefined;
}
const sourcesDir = () => path.resolve(typeof __dirname === "string" ? __dirname : "scripts/scrape", "sources");

export async function sourceFiles(): Promise<string[]> {
  if (globalThis.__PRIORS_SOURCES__) return Object.keys(globalThis.__PRIORS_SOURCES__).sort();
  return (await readdir(sourcesDir()))
    .filter((f) => /\.ts$/.test(f) && !f.startsWith("_") && !f.endsWith(".test.ts"))
    .sort();
}
/** The hash of the code a source file runs, when the bundle knows it. */
export const codeOf = (file: string) => globalThis.__PRIORS_CODE__?.sources[file];

/** Every Source in `files` (all files by default), with the file it came from. `only` keeps ids, or files' default ids. */
export async function loadSources(only?: string[], files?: string[]): Promise<{ src: Source; file: string }[]> {
  const out: { src: Source; file: string }[] = [];
  for (const f of files ?? (await sourceFiles())) {
    const mod = (await (globalThis.__PRIORS_SOURCES__?.[f]?.() ?? import(path.join(sourcesDir(), f)))) as {
      default?: Source;
      source?: Source;
      sources?: Source[];
    };
    const src = mod.default ?? mod.source;
    if (!src?.id) {
      if (!globalThis.__PRIORS_SOURCES__) console.warn(`skip ${f}: no default Source export`);
      continue;
    }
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
  for (const b of r.benchmarks)
    if (!r.rows.some((row) => row.benchmarkId === b.id)) throw new Error(`benchmark ${b.id} returned no rows`);
  for (const row of r.rows)
    if (!ids.has(row.benchmarkId) || !Number.isFinite(row.value)) throw new Error(`invalid row for ${row.benchmarkId}`);
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
/** Reads a source's watched addresses (Source.watch) as probes will ask them later. Undefined when one cannot be read: the source is then checked the ordinary way. */
export async function readWatch(watch: NonNullable<Source["watch"]>): Promise<Input[] | undefined> {
  try {
    return await Promise.all(
      watch.map(async (w) => {
        const headers = { "user-agent": UA, accept: "*/*" };
        const res = await fetch(w.url, { headers, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`${res.status} ${w.url}`);
        const body = Buffer.from(await res.arrayBuffer());
        const etag = res.headers.get("etag"),
          lm = res.headers.get("last-modified");
        return {
          url: w.url,
          headers,
          hash: bodyHash(body, w.strip),
          bytes: body.length,
          ...(w.strip ? { strip: w.strip } : {}),
          ...(w.lag ? { lag: true } : {}),
          ...(etag && !w.strip ? { etag } : {}),
          ...(lm && !w.strip ? { lastModified: lm } : {}),
        };
      }),
    );
  } catch {
    return undefined;
  }
}

/** Where the bodies a source read are kept: one file per input, so a later scrape can read what is known not to have changed. */
export const bodiesDir = (id: string) => path.join(cacheDir(), "bodies", id);

/**
 * The answers a scrape can take from what this run already knows, instead of asking the site again: for an address the
 * probe just found unchanged (or a content-hashed file, which cannot change), the body kept from the last scrape; for one
 * that answered with other bytes, those bytes. Anything else (a new address, one that did not answer in time, a browser
 * page) is asked for real. A kept body is used only when it still has the hash the probe compared against.
 */
export function replayFrom(
  s: SourceState,
  answer: (i: Input) => ProbeResult | undefined,
  immutable: (url: string) => boolean,
): NonNullable<Recording["replay"]> | undefined {
  if (s.watching?.length || s.live || !s.inputs.length || s.unprobeable.length) return undefined;
  const byKey = new Map(s.inputs.filter((i) => !i.page).map((i) => [inputKey(i), i])),
    dir = bodiesDir(s.id);
  // The keys the source's pages name now (sealed.ts), from the bodies their probe brought; asked once, when a sealed file needs one.
  let keys: Map<string, string> | undefined;
  const keyNow = (url: string) => {
    keys ??= new Map(s.inputs.filter((i) => !i.sealed).flatMap((i) => [...(answer(i)?.keys ?? [])]));
    try {
      return keys.get(new URL(url).pathname);
    } catch {
      return undefined;
    }
  };
  return (key) => {
    const i = byKey.get(key);
    if (!i) return undefined;
    // A wall that refused the scraper is not asked again here (probe.ts `refused`): the next full scrape tries it.
    const wall = i.hash.match(/^status (401|403)$/)?.[1];
    if (wall) return { status: Number(wall), body: Buffer.alloc(0), stored: true };
    const a: ProbeResult | undefined = immutable(i.url) ? { verdict: "same", ms: 0, bytes: 0 } : answer(i);
    if (!a || a.verdict === "unknown") return undefined;
    if (a.verdict === "changed")
      return a.body
        ? { status: 200, body: a.body, etag: a.etag, lastModified: a.lastModified, mime: a.mime }
        : undefined;
    // The same, in other bytes it already has: a page that names new keys for sealed files, or a file sealed under one
    // (sealed.ts). Read as it came now, so pages and files match; the kept copies carry the old keys.
    if (a.body)
      return { status: 200, body: a.body, etag: a.etag, lastModified: a.lastModified, mime: a.mime, same: true };
    const status = i.hash.match(/^status (\d+)$/)?.[1];
    if (status)
      return Number(status) >= 200 && Number(status) <= 599
        ? { status: Number(status), body: Buffer.alloc(0), stored: true }
        : undefined;
    let body: Buffer;
    try {
      body = readFileSync(bodyFile(dir, key));
    } catch {
      return undefined;
    }
    // A sealed file's hash is of what it holds, which takes its page's key to see: a 304 said it is the file kept.
    if (!i.sealed && bodyHash(body, i.strip) !== i.hash) return undefined;
    // But a page that came now may name a new key, and a 304 may come from the publisher's CDN, which still holds the file
    // sealed under the old one (2026-12-22: Artificial Analysis failed 16 h on "unable to authenticate data"). The kept file
    // is handed over only if the key the page names now opens it; otherwise the scrape asks for the file itself.
    if (i.sealed) {
      const k = keyNow(i.url);
      if (k) {
        try {
          unseal(body, k);
        } catch {
          return undefined;
        }
      }
    }
    return {
      status: 200,
      body,
      etag: i.etag,
      lastModified: i.lastModified,
      mime: i.mime,
      stored: true,
    } satisfies Replayed;
  };
}

export interface SourceRunOut {
  /** Where the pages a probe called changed differ, when the result stayed the same. */ differed?: string[];
  /** What the read lost against the cached result, when it was held back for that (source-cache.ts). */ held?: string[];
  result?: ScrapeResult;
  error?: string;
  rawPath: string;
  started: string;
  ms: number;
  changed: boolean;
  statusChanged: boolean;
  fresh: Fresh;
  /** Bytes it downloaded. */ bytes?: number;
  /** Asked again right after, its addresses already answered differently. */ volatile?: boolean;
  /** Requests it sent, and requests answered from what the run already had. */ sent?: number;
  replayed?: number;
}

/** Scrapes one source, validates it, saves its raw files and records it in `state`. Never throws. */
/** `alive` lets a caller that stopped waiting (a lane's deadline) keep a late result out of the cache. */
/** `replay` hands the scrape answers this run already has (`replayFrom`): it then asks the site only for what is new. */
export async function scrapeOne(
  src: Source,
  file: string,
  date: string,
  state: CacheState,
  log = makeContext(src.id).log,
  alive: () => boolean = () => true,
  replay?: Recording["replay"],
): Promise<SourceRunOut> {
  const started = new Date().toISOString(),
    t0 = Date.now();
  const ctx = makeContext(src.id, log);
  // The watched addresses are read first: a change that lands while the scrape runs then still shows on the next ask.
  const watching = src.watch?.length ? await readWatch(src.watch) : undefined;
  let rawPath = "",
    result: ScrapeResult | undefined,
    error: string | undefined;
  // A live source is never asked, and one with watched addresses is asked those: neither is read from kept bodies, so none are kept.
  const keep = src.live || src.watch?.length ? undefined : bodiesDir(src.id);
  const { rec } = await recording(
    async () => {
      try {
        const r = await src.scrape(ctx);
        rawPath = await saveRaw(src.id, date, r.raw);
        validate(r);
        result = r;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    },
    { replay, keep, strip: src.strip },
  );
  const ms = Date.now() - t0;
  const bytes = replay ? 0 : [...rec.inputs.values()].reduce((n, i) => n + i.bytes, 0);
  if (!alive())
    return {
      error: "abandoned at its deadline",
      rawPath,
      started,
      ms,
      changed: false,
      statusChanged: false,
      fresh: { labels: [], benchmarks: [], discoveries: [] },
    };
  let inputs = [...rec.inputs.values()],
    unprobeable = [...rec.unprobeable];
  // A source that names the addresses that decide (Source.watchUrls) is asked only those; what else its page did no longer matters.
  if (src.watchUrls) {
    const named = inputs.filter((i) => src.watchUrls!.test(i.url));
    if (named.length) {
      inputs = named;
      unprobeable = unprobeable.filter((u) => !u.startsWith("page "));
    }
  }
  // A live source is never asked whether it changed, and one with watched addresses is asked those: its own inputs are not kept.
  if (src.live || watching) inputs = [];
  if (src.live || watching) unprobeable = [];
  // Asked again at once, before anything can have changed: an address that already answers differently (a page that is new on
  // every load, a site that refuses anything but a browser) cannot say whether the source changed, so the source is checked by scraping.
  // (Not after a scrape that read this run's answers: those addresses were asked a moment ago.)
  let volatile = false;
  if (result && inputs.length && !unprobeable.length && !rec.replayed) {
    const { Prober } = await import("./probe");
    const p = new Prober(),
      timer = setTimeout(() => p.deadline(), 5_000);
    volatile = (await p.source(inputs)).verdict === "changed";
    clearTimeout(timer);
    p.close();
  }
  // Everything it read can be asked again with a plain request, and nothing was left out of what is asked.
  const replayable =
    !!result &&
    !src.live &&
    !watching &&
    !src.watchUrls &&
    !unprobeable.length &&
    inputs.length > 0 &&
    inputs.every((i) => !i.page);
  const out = recordScrape(state, src.id, file, {
    result,
    error,
    inputs,
    watching,
    unprobeable,
    live: src.live,
    ms,
    at: t0,
    code: codeOf(file),
    replayed: rec.replayed > 0,
    replayable,
  });
  const st = state.sources[src.id];
  if (volatile && st) {
    if ((st.probeMisses ?? 0) < 2) st.relapses = (st.relapses ?? 0) + 1;
    st.probeMisses = Math.max(2, st.probeMisses ?? 0);
    st.missAt = t0;
  }
  // Bodies of addresses the source no longer reads are dropped.
  if (keep && result) {
    try {
      const wanted = new Set(inputs.map((i) => path.basename(bodyFile(keep, inputKey(i)))));
      for (const f of readdirSync(keep)) if (!wanted.has(f)) unlinkSync(path.join(keep, f));
    } catch {
      /* nothing kept */
    }
  }
  // The probe brought other bytes and the result is what it was: say where the pages differ, so the noise can be named.
  const differed =
    result && !out.changed && !out.held && rec.moved?.size
      ? [...rec.moved.values()].map((m) => {
          const d = firstDifference(m.was, m.now, m.strip);
          return d ? `${m.url} ${d}` : `${m.url} differs only in what is already left out`;
        })
      : undefined;
  return {
    result,
    error,
    rawPath,
    started,
    ms,
    bytes,
    volatile,
    sent: rec.sent,
    replayed: rec.replayed,
    ...(differed ? { differed } : {}),
    ...out,
  };
}
