/**
 * The dataset is 3.5 MB of JSON (673 KB on the wire) and a publish changes a few kilobytes of it. A browser keeps the last one it read
 * (src/components/core-store.ts) and names it in a cookie, which next.config.ts turns into the address of what changed since: copies out of the
 * earlier text and the new text between them. The result is checked against its SHA-256, so a wrong copy is never shown, only asked for again whole.
 */
/** Holds the first characters of the hash of the dataset this browser has, and is sent only with requests for the dataset. */
export const CORE_COOKIE = "priors-core";
export const HELD = "held",
  WHOLE = "whole";
/** On a response that holds a difference: the dataset it is from. */
export const FROM_HEADER = "X-Priors-From";
export const HASH_CHARS = 12;

/** `text[i]`, then `length[i]` characters of the earlier text, starting `at[i]` after the end of the copy before. `to`: SHA-256 of the result. */
export interface CoreDelta {
  from: string;
  to: string;
  text: string[];
  at: number[];
  length: number[];
}

const SPAN = 16,
  WORTH = 24,
  NEARBY = 8; // Characters hashed to find a copy, the shortest copy worth naming, and the shortest that carries on from the last.
const PRIME = 0x01000193,
  BITS = 22;

/** What turns `a` into `b`: at each position, carry on from the last copy, else look up where these characters were in `a`. */
export function diffText(a: string, b: string): Pick<CoreDelta, "text" | "at" | "length"> {
  const out = { text: [] as string[], at: [] as number[], length: [] as number[] };
  const slot = (h: number) => Math.imul(h, 0x9e3779b1) >>> (32 - BITS);
  const hash = (s: string, i: number) => {
    let h = 0;
    for (let j = 0; j < SPAN; j++) h = (Math.imul(h, PRIME) + s.charCodeAt(i + j)) | 0;
    return h;
  };
  let drop = 1;
  for (let i = 1; i < SPAN; i++) drop = Math.imul(drop, PRIME);
  const roll = (s: string, h: number, i: number) =>
    (Math.imul((h - Math.imul(s.charCodeAt(i), drop)) | 0, PRIME) + s.charCodeAt(i + SPAN)) | 0;
  const seen = new Int32Array(1 << BITS).fill(-1);
  if (a.length >= SPAN) for (let i = 0, h = hash(a, 0); i + SPAN <= a.length; h = roll(a, h, i++)) seen[slot(h)] = i;
  const run = (x: number, y: number) => {
    let n = 0;
    while (x + n < a.length && y + n < b.length && a.charCodeAt(x + n) === b.charCodeAt(y + n)) n++;
    return n;
  };
  let i = 0,
    written = 0,
    shift = 0,
    end = 0,
    h = 0,
    hashed = -2;
  while (i + SPAN <= b.length) {
    let x = i + shift,
      n = x >= 0 ? run(x, i) : 0,
      enough = NEARBY;
    if (n < WORTH) {
      h = hashed === i - 1 ? roll(b, h, hashed) : hash(b, i);
      hashed = i;
      const y = seen[slot(h)],
        m = y < 0 ? 0 : run(y, i);
      if (m > n) {
        n = m;
        x = y;
        enough = WORTH;
      }
    }
    if (n < enough) {
      i++;
      continue;
    }
    let back = 0;
    while (i - back > written && x > back && a.charCodeAt(x - back - 1) === b.charCodeAt(i - back - 1)) back++;
    out.text.push(b.slice(written, i - back));
    out.at.push(x - back - end);
    out.length.push(n + back);
    i += n;
    written = i;
    end = x + n;
    shift = end - i;
  }
  out.text.push(b.slice(written));
  out.at.push(0);
  out.length.push(0);
  return out;
}

export function applyDelta(a: string, { text, at, length }: Pick<CoreDelta, "text" | "at" | "length">): string {
  let out = "",
    x = 0;
  for (let i = 0; i < text.length; i++) {
    x += at[i];
    out += text[i] + a.slice(x, (x += length[i]));
  }
  return out;
}

/** SHA-256 in hex, in a browser and in Node. */
export async function coreHash(data: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    typeof data === "string" ? new TextEncoder().encode(data) : data,
  );
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}
/** The answer for a browser that already has the dataset: all of it is a copy. */
export const nothingNew = (hash: string): CoreDelta => ({
  from: hash.slice(0, HASH_CHARS),
  to: hash,
  text: [""],
  at: [0],
  length: [2 ** 31],
});
