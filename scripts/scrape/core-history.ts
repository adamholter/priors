/** The datasets published last, kept beside the source cache so each publish can carry what changed since each of them (src/lib/core-delta.ts). */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { applyDelta, diffText, HASH_CHARS } from "../../src/lib/core-delta";
import { cacheDir } from "./source-cache";

/** About three days of publishes. Each difference takes 0.15 s to make. */
export const KEEP_CORES = 30;
export interface PackedDelta {
  from: string;
  bytes: Buffer;
}
const dir = () => path.join(cacheDir(), "cores");
/** `<time>-<hash>.json.gz`, newest first. */
const kept = () =>
  existsSync(dir())
    ? readdirSync(dir())
        .filter((f) => /^\d+-[0-9a-f]+\.json\.gz$/.test(f))
        .sort((a, b) => parseInt(b) - parseInt(a))
    : [];

/** What changed since each kept dataset, each proven by applying it. One that cannot be read, or saves less than half, is left out: its readers get the whole file. */
export function coreDeltas(text: string, hash: string, wholeSize: number): PackedDelta[] {
  return kept().flatMap((f) => {
    const from = f.split(/[-.]/)[1];
    if (hash.startsWith(from)) return [];
    try {
      const earlier = gunzipSync(readFileSync(path.join(dir(), f))).toString("utf8"),
        changes = diffText(earlier, text);
      if (applyDelta(earlier, changes) !== text) return [];
      const bytes = gzipSync(JSON.stringify({ from, to: hash, ...changes }));
      return bytes.length < wholeSize / 2 ? [{ from, bytes }] : [];
    } catch {
      return [];
    }
  });
}

/** Remembers a dataset once it is live. */
export function keepCore(hash: string, gz: Buffer, now = Date.now()) {
  const from = hash.slice(0, HASH_CHARS);
  if (kept()[0]?.includes(from)) return;
  mkdirSync(dir(), { recursive: true });
  const file = path.join(dir(), `${now}-${from}.json.gz`);
  writeFileSync(`${file}.part`, gz);
  renameSync(`${file}.part`, file);
  for (const f of kept().slice(KEEP_CORES)) rmSync(path.join(dir(), f), { force: true });
}
