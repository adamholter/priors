import { readRuntimeFile } from "@/lib/runtime-files";
import { gunzipSync } from "node:zlib";
import type { Snapshot } from "./types";
import type { MixLibrary } from "../onboarding/library";
import { canonicalizeSnapshot } from "./canonical-snapshot";
import { shareStrings } from "./share-strings";
import { parseTopLevel } from "./parse-snapshot";
import { withCatalog } from "./catalog";
import { withLabIdentity } from "./lab-identity";
import { decodeHistoryArchive, HISTORY_ARCHIVE, type HistoryArchive } from "../lib/history-archive";

/**
 * Where the live data comes from. The scrape job publishes each changed snapshot to the repo's `data-live`
 * branch (one commit, rewritten every time), not to `main`, so production reads the newest files from there
 * instead of from the build, and a data refresh never redeploys the site. Local runs and tests read the checkout;
 * `SNAPSHOT_BASE_URL` points anywhere else (empty turns it off).
 *
 * Freshness: after each publish the job writes the new data-live commit to Edge Config (`dataLive`, see
 * scripts/scrape/publish.ts). Each instance reads that pointer at most every POINTER_TTL_MS and fetches files at that
 * commit (`raw.githubusercontent.com/<owner>/<repo>/<sha>/...`): those addresses never change, so neither GitHub's
 * 5-minute CDN cache nor ours can serve an old copy, and new data shows within seconds. Without a usable pointer
 * (no EDGE_CONFIG, a read error, or a pointer the job has not confirmed for POINTER_STALE_MS) it reads the branch and
 * keeps each file REMOTE_TTL_MS, as before.
 */
const REPO_RAW = "https://raw.githubusercontent.com/adamholter/priors";
const REMOTE_DEFAULT = `${REPO_RAW}/data-live/data/snapshots`;
export const remoteBase = () =>
  (
    process.env.SNAPSHOT_BASE_URL ?? (process.env.VERCEL || process.env.PRIORS_CLOUDFLARE === "1" ? REMOTE_DEFAULT : "")
  ).replace(/\/$/, "");
const REMOTE_TTL_MS = 60_000;
/** Short, because a publish someone is waiting on waits one of these before it clears the CDN (scripts/scrape/job.ts). */
const POINTER_TTL_MS = 8_000;
/**
 * The job confirms the pointer with every publish and at least every six hours (CONFIRM_MS in scripts/scrape/housekeeping.ts);
 * one unconfirmed for this long is not trusted. It was 50 minutes while the job wrote the pointer every 15: that was 96
 * writes a day to say nothing had changed.
 */
const POINTER_STALE_MS = 13 * 60 * 60_000;

/** `hash`: SHA-256 of the packed dataset. */
type CoreMeta = Pick<Snapshot, "date" | "generatedAt"> & { hash?: string };
interface DataPointer {
  coreP2?: CoreMeta & { version: string; repaired?: boolean; deltas?: string[] };
  sha: string;
  published?: string;
  checked?: string;
}
/** `repaired`: the publisher proved that this build's identity repair changes nothing in the commit's latest file (`isRepaired`). */
let pointer: {
  core?: CoreMeta;
  deltas?: string[];
  repaired?: boolean;
  at: number;
  sha: string | null;
  pending?: Promise<string | null>;
} = { at: 0, sha: null };

/** A value the ops scripts keep in Edge Config (`writeConfigItem` in scripts/scrape/publish.ts), or null when there is none. Throws when it cannot be asked. */
export async function configItem<T>(key: string): Promise<T | null> {
  if (!process.env.EDGE_CONFIG) return null;
  const u = new URL(process.env.EDGE_CONFIG),
    token = u.searchParams.get("token");
  const res = await fetch(`${u.origin}${u.pathname}/item/${key}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  return res.ok ? ((await res.json()) as T) : null;
}

/** The data-live commit to read, or null to read the branch. Never throws. */
export function liveCommit(now = Date.now()): Promise<string | null> {
  if (!process.env.EDGE_CONFIG || remoteBase() !== REMOTE_DEFAULT) return Promise.resolve(null);
  if (now - pointer.at < POINTER_TTL_MS) return Promise.resolve(pointer.sha);
  if (pointer.pending) return pointer.pending;
  let core: CoreMeta | undefined,
    deltas: string[] | undefined,
    repaired = false;
  const pending = (async () => {
    try {
      const p = await configItem<DataPointer>("dataLive");
      if (!p) return null;
      if (
        p.coreP2?.date &&
        p.coreP2.version &&
        p.coreP2.version === process.env.PRIORS_CORE_VERSION &&
        Number.isFinite(Date.parse(p.coreP2.generatedAt))
      ) {
        core = p.coreP2;
        deltas = p.coreP2.deltas;
        repaired = p.coreP2.repaired === true;
      }
      const checked = Date.parse(p.checked ?? p.published ?? "");
      return /^[0-9a-f]{40}$/.test(p.sha ?? "") && Number.isFinite(checked) && Date.now() - checked < POINTER_STALE_MS
        ? p.sha
        : null;
    } catch {
      return null;
    }
  })().then((sha) => {
    pointer = { at: Date.now(), sha, core, deltas, repaired };
    return sha;
  });
  pointer = { ...pointer, pending };
  return pending;
}
/** Test hook: forget the cached pointer. */
export const resetLiveCommit = () => {
  pointer = { at: 0, sha: null };
};

async function fetchRemote(file: string, sha: string | null, dir = "data/snapshots"): Promise<Buffer | null> {
  const base = sha ? `${REPO_RAW}/${sha}/${dir}` : remoteBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/${file}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/**
 * Finished days, which a Vercel build leaves out of its functions (`outputFileTracingExcludes` in next.config.ts): read from the repo at
 * the commit the build was made from, an address that never changes. data-live keeps only the last days, so it cannot stand in. The gzipped
 * bytes of the last few are kept. A 404 is remembered as "no such day"; any other failure is asked again. Off without a commit or live data,
 * and on Cloudflare, which serves its own copies.
 */
const ARCHIVE_START = "2026-09-05",
  MAX_ARCHIVED = 6;
const archived = new Map<string, Promise<Buffer | null>>(),
  absent = new Set<string>();
function archivedFile(file: string): Promise<Buffer | null> {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA,
    day = file.slice(0, 10);
  if (
    !sha ||
    !remoteBase() ||
    process.env.PRIORS_CLOUDFLARE === "1" ||
    !/^\d{4}-\d{2}-\d{2}(\.library)?\.json\.gz$/.test(file)
  )
    return Promise.resolve(null);
  if (absent.has(file) || day < ARCHIVE_START || day > new Date().toISOString().slice(0, 10))
    return Promise.resolve(null);
  let p = archived.get(file);
  if (p)
    archived.delete(file); // re-inserted below as the most recently used
  else
    p = fetch(`${REPO_RAW}/${sha}/data/snapshots/${file}`, { cache: "no-store", signal: AbortSignal.timeout(8000) })
      .then(async (res) => {
        if (res.status === 404) absent.add(file);
        if (!res.ok) throw new Error(`${file}: ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      })
      .catch(() => {
        archived.delete(file);
        return null;
      });
  archived.set(file, p);
  while (archived.size > MAX_ARCHIVED) archived.delete(archived.keys().next().value!);
  return p;
}
/** A file of `data/snapshots`: the build's copy, else the archived one. Throws when there is neither. */
async function snapshotFile(file: string): Promise<Buffer> {
  try {
    return await readRuntimeFile(`data/snapshots/${file}`);
  } catch (e) {
    const raw = await archivedFile(file);
    if (raw) return raw;
    throw e;
  }
}

const WINDOW_DAYS = 30;
/** Only a dated file from the last month can be live: anything else is not worth a network call or a cache slot. */
function withinLiveWindow(file: string, liveDate: string): boolean {
  const day = Date.parse(`${file.slice(0, 10)}T00:00:00Z`),
    live = Date.parse(`${liveDate}T00:00:00Z`);
  return Number.isFinite(day) && Number.isFinite(live) && day <= live && live - day <= WINDOW_DAYS * 86_400_000;
}
/** Parsed snapshots are about 15 MB each, so only the few most recently used stay in memory: the live one and whichever dated links are being opened. */
const MAX_SNAPSHOTS = 6;

/**
 * One remote file. Read at the pointer's commit it is kept until the pointer moves (that address never changes);
 * read from the branch it is kept for the TTL. When a refresh fails the last good copy keeps serving.
 */
function remoteCache<T>(parse: (raw: Buffer, repaired: boolean) => T) {
  const entries = new Map<string, { at: number; sha: string | null; value: T | null; pending?: Promise<T | null> }>();
  return async (file: string): Promise<T | null> => {
    const sha = await liveCommit();
    // Taken with the commit, before the download: the pointer can move while the file is on its way.
    const repaired = !!sha && file === "latest.json.gz" && pointer.sha === sha && pointer.repaired === true;
    const hit = entries.get(file);
    if (hit && !hit.pending && (sha ? hit.sha === sha : !hit.sha && Date.now() - hit.at < REMOTE_TTL_MS))
      return hit.value;
    if (hit?.pending && hit.sha === sha) return hit.pending;
    const pending = fetchRemote(file, sha).then((raw) => {
      let value: T | null = hit?.value ?? null,
        got = false;
      if (raw)
        try {
          value = parse(raw, repaired);
          got = true;
        } catch {
          /* keep the last good copy */
        }
      entries.delete(file); // re-inserted below as the most recently used
      // A failed read at a new commit keeps the old copy but not the new commit, so the next request tries again.
      entries.set(file, { at: Date.now(), sha: got ? sha : (hit?.sha ?? null), value });
      while (entries.size > MAX_SNAPSHOTS) entries.delete(entries.keys().next().value!);
      return value;
    });
    entries.set(file, { at: hit?.at ?? 0, sha, value: hit?.value ?? null, pending });
    return pending;
  };
}
/** A Workers isolate has no room for JSON.parse of a whole snapshot; everywhere else it is the faster of the two. */
const parseJson = (bytes: Buffer): Snapshot =>
  process.env.PRIORS_CLOUDFLARE === "1" ? parseTopLevel<Snapshot>(bytes) : JSON.parse(bytes.toString("utf8"));
/** A snapshot file, parsed, with its identities repaired (unless `repaired` says they are) and its repeated strings shared (40% less memory). */
export function parseSnapshot(raw: Buffer, repaired = false): Snapshot {
  const s = parseJson(gunzipSync(raw));
  return shareStrings(withLabIdentity(catalogued(repaired ? s : canonicalizeSnapshot(s))));
}
/** Today's descriptions and categories on every snapshot, so a day saved before they were written reads the same as the live one. */
const catalogued = (s: Snapshot): Snapshot => ({ ...s, benchmarks: s.benchmarks.map(withCatalog) });
const remoteSnapshot = remoteCache(parseSnapshot);
const remoteLibrary = remoteCache((raw) => JSON.parse(gunzipSync(raw).toString("utf8")) as MixLibrary);

/** Load a snapshot by date, or the latest. Memoized: the gzip+JSON.parse is
 *  significant and /og renders a dozen card designs per open. */
const snapshots = new Map<string, Promise<Snapshot | null>>();
export function snapshotFileForDate(date?: string): string {
  if (!date) return "latest.json.gz";
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
    ? `${date}.json.gz`
    : "latest.json.gz";
}
export function loadSnapshot(date?: string): Promise<Snapshot | null> {
  const file = snapshotFileForDate(date);
  // Without live data a build has only finished days dated, so today's date answers with latest when latest is today's.
  if (!remoteBase())
    return bundledSnapshot(file).then(
      async (s) =>
        s ??
        (file === "latest.json.gz"
          ? null
          : bundledSnapshot("latest.json.gz").then((l) => (l && file === `${l.date}.json.gz` ? l : null))),
    );
  return remoteSnapshot("latest.json.gz").then(async (live) => {
    // Today's dated file is rewritten all day, so a build's copy of it is old: the live latest is today's.
    if (file === "latest.json.gz" || (live && file === `${live.date}.json.gz`))
      return live ?? bundledSnapshot("latest.json.gz");
    return (await bundledSnapshot(file)) ?? (live && withinLiveWindow(file, live.date) ? remoteSnapshot(file) : null);
  });
}

function bundledSnapshot(file: string): Promise<Snapshot | null> {
  let p = snapshots.get(file);
  if (p) {
    snapshots.delete(file);
    snapshots.set(file, p);
  } // most recently used last
  else {
    p = (async () => {
      try {
        return parseSnapshot(await snapshotFile(file));
      } catch {
        snapshots.delete(file);
        return null;
      } // a failed download is asked again
    })();
    snapshots.set(file, p);
    while (snapshots.size > MAX_SNAPSHOTS) snapshots.delete(snapshots.keys().next().value!);
  }
  return p;
}

/** One snapshot by date, uncached: for walking every date without keeping them all in memory. */
export async function readSnapshot(date: string): Promise<Snapshot | null> {
  try {
    return parseSnapshot(await snapshotFile(`${date}.json.gz`));
  } catch {
    return null;
  }
}

const remoteArchive = remoteCache(decodeHistoryArchive);
let bundledArchive: Promise<HistoryArchive | null> | undefined;
/** Every dated snapshot in one columnar file (`src/lib/history-archive.ts`): the live copy, else the build's. Null when neither is there. */
export async function loadHistoryArchive(): Promise<HistoryArchive | null> {
  if (remoteBase()) {
    const live = await remoteArchive(HISTORY_ARCHIVE);
    if (live) return live;
  }
  return (bundledArchive ??= readRuntimeFile(`data/snapshots/${HISTORY_ARCHIVE}`)
    .then(decodeHistoryArchive)
    .catch(() => null));
}

/** Load the precomputed mix library for a snapshot date, or null when absent. */
export async function loadMixLibrary(date?: string): Promise<MixLibrary | null> {
  const file = date ? `${date}.library.json.gz` : "latest.library.json.gz";
  // Today's dated file is rewritten all day and a build may not have it, so the live latest answers for today, as in `loadSnapshot`.
  if (remoteBase()) {
    const live = await remoteLibrary("latest.library.json.gz");
    if (live && (!date || live.date === date)) return live;
  }
  const read = async (f: string) => {
    try {
      return JSON.parse(gunzipSync(await snapshotFile(f)).toString("utf8")) as MixLibrary;
    } catch {
      return null;
    }
  };
  const own = await read(file);
  if (own || !date) return own;
  const latest = await read("latest.library.json.gz");
  return latest?.date === date ? latest : null;
}

// Keep only one immutable response. A failed download falls through to the regular snapshot loader.
let prepared: { sha: string; body: Promise<ArrayBuffer | null> } | undefined;
export async function liveCore() {
  const sha = await liveCommit(),
    { core: meta, deltas } = pointer;
  if (!sha || pointer.sha !== sha || !meta) return null;
  return {
    ...meta,
    /** What changed since the dataset whose hash starts so (src/lib/core-delta.ts), or null when this publish has none for it. */
    delta: (from: string) =>
      deltas?.includes(from)
        ? fetchRemote(`${from}.json.gz`, sha, "core-deltas")
            .then((raw) => raw && gunzipSync(raw).toString("utf8"))
            .catch(() => null)
        : Promise.resolve(null),
    body() {
      if (prepared?.sha === sha) return prepared.body;
      const body = fetchRemote("latest.core-p2.json.gz", sha)
        .then((raw) => {
          if (!raw) return null;
          const bytes = gunzipSync(raw);
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer;
        })
        .catch(() => null)
        .then((bytes) => {
          if (!bytes && prepared?.body === body) prepared = undefined;
          return bytes;
        });
      prepared = { sha, body };
      return body;
    },
  };
}
