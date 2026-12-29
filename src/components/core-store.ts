import type { Snapshot } from "@/data/types";
import { unpackSnapshot, type PackedSnapshot } from "@/data/packed-snapshot";
import { applyDelta, CORE_COOKIE, coreHash, FROM_HEADER, HASH_CHARS, WHOLE, type CoreDelta } from "@/lib/core-delta";

/** The last dataset this browser read, kept so the next one can be sent as what changed since (src/lib/core-delta.ts), and shared by its tabs. */
export const CORE = "/api/snapshot?view=core&packed=2";
export const CHANNEL = "priors:core-p2";
const KEEP_SECONDS = 30 * 86_400;
const cookie = (value: string, seconds: number) => {
  document.cookie = `${CORE_COOKIE}=${value}; path=/api/snapshot; max-age=${seconds}; samesite=lax`;
};
const open = async () => {
  try {
    return await window.caches.open(CHANNEL);
  } catch {
    return undefined; /* Private browsing or a restricted origin. */
  }
};
const parse = (text: string) => unpackSnapshot((JSON.parse(text) as { snapshot: PackedSnapshot }).snapshot);

export const heldCore = async () => (await open())?.match(CORE).catch(() => undefined);

/** Remembers a dataset. The cookie follows the copy, so the server is never told of one that was not kept. */
async function keep(bytes: Uint8Array<ArrayBuffer>, version: string, hash?: string) {
  const cache = await open();
  if (!cache) return;
  hash ??= await coreHash(bytes);
  await cache.put(
    CORE,
    new Response(bytes, {
      headers: {
        "X-Priors-Version": version,
        "X-Priors-Hash": hash,
        "X-Priors-Time": String(Date.now()),
        "Content-Type": "application/json",
      },
    }),
  );
  cookie(hash.slice(0, HASH_CHARS), KEEP_SECONDS);
}

async function applied(response: Response, from: string) {
  const held = await heldCore();
  if (!held?.headers.get("X-Priors-Hash")?.startsWith(from)) return null;
  const [text, delta] = await Promise.all([held.text(), response.json() as Promise<CoreDelta>]),
    next = applyDelta(text, delta),
    bytes = new TextEncoder().encode(next);
  return (await coreHash(bytes)) === delta.to ? { text: next, bytes, hash: delta.to } : null;
}

/** Reads an answer to a dataset request, whole or as what changed since the copy kept here, and keeps it for the next one. `now`: finish keeping it before returning. */
export async function readCore(
  response: Response,
  address: string,
  { signal, now }: { signal?: AbortSignal; now?: boolean } = {},
): Promise<Snapshot> {
  const from = response.headers.get(FROM_HEADER);
  let made: { text: string; bytes: Uint8Array<ArrayBuffer>; hash?: string } | null = from
    ? await applied(response, from).catch(() => null)
    : null;
  if (from && !made) {
    // The copy is gone, or is not the one the cookie names: another tab replaced it, or the browser cleared it.
    cookie("", 0);
    response = await fetch(`${address}&${WHOLE}=1`, { signal });
    if (!response.ok) throw Error("Could not load benchmark data.");
  }
  if (!made) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    made = { text: new TextDecoder().decode(bytes), bytes };
  }
  const { text, bytes, hash } = made,
    snapshot = parse(text);
  const kept = () => keep(bytes, snapshot.generatedAt, hash).catch(() => {});
  if (now) await kept();
  else setTimeout(kept, 1500); // After the page has drawn. The bytes, not the text: encoding 3.5 MB again held a slow phone for 0.2 s.
  return snapshot;
}
