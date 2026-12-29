/**
 * Writes data/snapshots/history.bin.gz from the dated snapshots: the file /api/history reads (src/lib/history-archive.ts).
 * A generated file: `build.ts` writes it after each scrape, the build writes it from the checkout. It is not committed;
 * the scrape job publishes it to the data-live branch.
 *
 * Each date's digest (what the archive keeps of a snapshot) is cached, keyed by the snapshot file's bytes and the code that
 * makes digests, so only a changed file (today's) is parsed: parsing all 110 takes 46 s on 4 cores. The cache is outside the
 * checkout (`digestDir`), so a new worktree's first build and a Vercel deploy find it too.
 * Usage: npx tsx scripts/scrape/history-archive.ts
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { parseSnapshot } from "../../src/data/load";
import {
  encodeHistoryDigests,
  historyDigest,
  HISTORY_ARCHIVE,
  type HistoryDigest,
} from "../../src/lib/history-archive";
import { splitHy4Preview } from "./retain-catalog";

const SNAP_DIR = path.resolve("data/snapshots");
/** Beside this checkout's copy of the archive: which finished days it was written from. */
const MARKER = path.resolve("data/raw/history-digests/finished-days");
/** Vercel keeps `.next/cache` from one deploy to the next; GitHub CI and the pre-push checkout keep `data/raw`; worktrees on one machine share. */
function digestDir(): { dir: string; shared: boolean } {
  if (process.env.VERCEL) return { dir: path.resolve(".next/cache/history-digests"), shared: false };
  if (process.env.CI) return { dir: path.dirname(MARKER), shared: false };
  return { dir: path.join(homedir(), ".cache/priors/history-digests"), shared: true };
}
const DAY_MS = 86_400_000;

/** Every file of this repo a digest is made by: this one and what it imports, however far down. Change one and every digest is made again. */
export async function digestCode(entry = "scripts/scrape/history-archive.ts"): Promise<string[]> {
  const seen = new Set<string>();
  const visit = async (file: string): Promise<void> => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = await readFile(path.resolve(file), "utf8");
    const imports = [
      ...text.matchAll(/^(?:import|export)\s(?!type\b)[^;"']*?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/gm),
    ].map((m) => m[1] ?? m[2]);
    await Promise.all(
      imports.map(async (spec) => {
        const base = spec.startsWith("@/")
          ? `src/${spec.slice(2)}`
          : spec.startsWith(".")
            ? path.posix.join(path.posix.dirname(file), spec)
            : undefined;
        if (!base) return;
        for (const f of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`])
          if (
            await stat(path.resolve(f)).then(
              (s) => s.isFile(),
              () => false,
            )
          )
            return visit(f);
        throw new Error(`${file} imports ${spec}, which is not a file here`);
      }),
    );
  };
  await visit(entry);
  return [...seen].sort();
}

async function codeKey(): Promise<string> {
  const h = createHash("sha1");
  for (const f of await digestCode()) h.update(f).update(await readFile(path.resolve(f)));
  return h.digest("hex");
}

/**
 * `today` names the day still being written: the site reads that day from the live snapshot, never from this file, so with it
 * the archive is written again only when a finished day was added or changed (or the digest code did). `always` writes regardless.
 */
export async function writeHistoryArchive(opts: { today?: string; always?: boolean } = {}): Promise<boolean> {
  const dates = (await readdir(SNAP_DIR).catch(() => [] as string[]))
    .map((f) => f.match(/^(\d{4}-\d{2}-\d{2})\.json\.gz$/)?.[1])
    .filter((d): d is string => !!d)
    .sort();
  const code = await codeKey();
  const { dir, shared } = digestDir(),
    used = new Set<string>();
  await Promise.all([dir, path.dirname(MARKER)].map((d) => mkdir(d, { recursive: true }).catch(() => {})));
  // The finished days as they are on disk now (name, size, time written), with the code that reads them.
  const finished = await Promise.all(
    dates
      .filter((d) => !opts.today || d < opts.today)
      .map(async (d) => {
        const st = await stat(path.join(SNAP_DIR, `${d}.json.gz`));
        return `${d}:${st.size}:${Math.round(st.mtimeMs)}`;
      }),
  );
  const signature = createHash("sha1").update(code).update(finished.join("\n")).digest("hex");
  if (opts.today && !opts.always) {
    const [last, have] = await Promise.all([
      readFile(MARKER, "utf8").catch(() => ""),
      stat(path.join(SNAP_DIR, HISTORY_ARCHIVE)).then(
        () => true,
        () => false,
      ),
    ]);
    if (have && last === signature) return false;
  }
  let parsed = 0;
  const read = async (date: string): Promise<HistoryDigest | null> => {
    let bytes: Buffer;
    try {
      bytes = await readFile(path.join(SNAP_DIR, `${date}.json.gz`));
    } catch {
      return null;
    }
    const key = createHash("sha1").update(code).update(bytes).digest("hex"),
      name = `${date}-${key.slice(0, 12)}.json.gz`,
      cached = path.join(dir, name);
    used.add(name);
    try {
      const hit = JSON.parse(gunzipSync(await readFile(cached)).toString("utf8")) as {
        key: string;
        digest: HistoryDigest;
      };
      if (hit.key === key) {
        if (shared) await utimes(cached, new Date(), new Date()).catch(() => {});
        return hit.digest;
      }
    } catch {
      /* not cached yet */
    }
    let digest: HistoryDigest;
    try {
      digest = historyDigest(splitHy4Preview(parseSnapshot(bytes)));
    } catch {
      return null;
    }
    parsed++;
    // Whole or not there: another worktree may be reading.
    const part = `${cached}.${process.pid}.tmp`;
    await writeFile(part, gzipSync(JSON.stringify({ key, digest }), { level: 1 }))
      .then(() => rename(part, cached))
      .catch(() => {});
    return digest;
  };
  const file = await encodeHistoryDigests(dates, read);
  const temp = path.join(SNAP_DIR, `${HISTORY_ARCHIVE}.${process.pid}.tmp`);
  await writeFile(temp, file);
  await rename(temp, path.join(SNAP_DIR, HISTORY_ARCHIVE));
  await writeFile(MARKER, signature).catch(() => {});
  // Digests of old code or old files: gone at once where only this build reads them, after a week unused where worktrees share.
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    if (used.has(f) || !/^\d{4}-\d{2}-\d{2}\b.*\.(gz|tmp)$/.test(f)) continue;
    const at = path.join(dir, f),
      old = shared
        ? await stat(at).then(
            (st) => Date.now() - st.mtimeMs > 7 * DAY_MS,
            () => false,
          )
        : true;
    if (old) await rm(at, { force: true }).catch(() => {});
  }
  console.log(
    `history archive: ${dates.length} dates (${parsed} parsed, ${dates.length - parsed} cached), ${(file.length / 1024).toFixed(0)} KB`,
  );
  return true;
}

if (process.argv[1]?.endsWith("history-archive.ts"))
  writeHistoryArchive()
    .then(() => {})
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
