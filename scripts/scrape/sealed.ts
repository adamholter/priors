/**
 * Data files sealed with a key that their page names (Artificial Analysis, sources/aa.ts). A page carries
 * `"manifest":{"path":"/data/<id>.txt","key":"<64 hex>"}`, and the file at that path is AES-256-GCM under that key
 * (IV = SHA-256(key)[0:12], the 16-byte tag at the end) and holds gzipped JSON. When the site renders a page again it
 * seals every file again under a new key, so the page and its files come back with other bytes while the data is the
 * same. Before 2026-12-17 every such render made the scheduled job read the whole source again (about 10 to 18 s each,
 * up to 20 times a day). The probe now compares them by what they hold: the page without its keys (SEAL_KEY, part of
 * the source's `strip`), the file by its opened contents (`Input.sealed`), opened with the key the page names now.
 */
import { createDecipheriv, createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";

/** A key in a page's manifest, without what is around it: the page is compared without it, the path still counts. */
export const SEAL_KEY = String.raw`(?<=\\*"manifest\\*":\{\\*"path\\*":\\*"/data/[0-9a-f]+\.txt\\*",\\*"key\\*":\\*")[0-9a-f]{64}`;
const MANIFEST = /\\*"manifest\\*":\{\\*"path\\*":\\*"(\/data\/[0-9a-f]+\.txt)\\*",\\*"key\\*":\\*"([0-9a-f]{64})\\*"/g;
/** Cheap test before a page is searched for keys. */
export const SEAL_MARK = "manifest";

/** The key each sealed file has in this page, by the file's path. Empty when the page names none. */
export function sealKeys(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(MANIFEST)) out.set(m[1], m[2]);
  return out;
}

/** What a sealed file holds (its JSON text, as bytes). Throws when the key does not open it. */
export function unseal(body: Buffer, keyHex: string): Buffer {
  const key = Buffer.from(keyHex, "hex"),
    iv = createHash("sha256").update(key).digest().subarray(0, 12);
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(body.subarray(body.length - 16));
  const plain = Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]);
  // The gzip header holds the moment it was packed: compared unpacked, so packing it again is not a change.
  try {
    return gunzipSync(plain);
  } catch {
    return plain;
  }
}
