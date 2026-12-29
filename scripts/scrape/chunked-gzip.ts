/**
 * Gzip that git can send as a difference.
 *
 * The live branch holds the snapshot as one gzip file, and every publish uploaded all 2.3 MB of it: a gzip stream
 * depends on everything before each byte, so one changed score changes the whole file and git finds nothing in common
 * with the last version. Here the text is cut into pieces at places chosen by the text itself (so an insertion moves
 * only the cuts near it) and each piece is its own gzip member. Members one after another are still one valid gzip
 * file (`gunzipSync`, `gunzip`, Python's gzip all read it), a few percent larger. A piece whose text did not change
 * compresses to the same bytes as before, so a push carries only the pieces that did.
 */
import { gzipSync } from "node:zlib";

/** Cuts fall after a `}` or `]` followed by a comma, where the bytes before it hash to a multiple of this: pieces average about 100 KB of text. */
const EVERY = 256;
const WINDOW = 48,
  MIN_PIECE = 16_384;

/** Where `text` (as UTF-8 bytes) is cut. Depends only on the bytes near each cut. */
export function cuts(buf: Buffer): number[] {
  const out: number[] = [];
  let last = 0;
  for (let i = WINDOW; i < buf.length - 1; i++) {
    if (buf[i] !== 0x2c || (buf[i - 1] !== 0x7d && buf[i - 1] !== 0x5d) || i + 1 - last < MIN_PIECE) continue;
    let h = 2166136261;
    for (let k = i - WINDOW; k < i; k++) h = Math.imul(h ^ buf[k], 16777619);
    if ((h >>> 0) % EVERY === 0) {
      out.push(i + 1);
      last = i + 1;
    }
  }
  return out;
}

/** `text` as a gzip file of independent members. */
export function gzipChunks(text: string | Buffer): Buffer {
  const buf = typeof text === "string" ? Buffer.from(text, "utf8") : text;
  const parts: Buffer[] = [];
  let from = 0;
  for (const to of [...cuts(buf), buf.length]) {
    if (to > from) parts.push(gzipSync(buf.subarray(from, to)));
    from = to;
  }
  return parts.length ? Buffer.concat(parts) : gzipSync(buf);
}
