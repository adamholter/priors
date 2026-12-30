/** A tab left open across a deploy asks for a script the new build no longer has. A reload gets the new build; the page's address holds its state. */
export const STALE_CHUNK =
  /ChunkLoadError|Failed to load chunk|Loading (?:CSS )?chunk .+ failed|dynamically imported module/i;
const KEY = "priors:chunk-reload",
  AGAIN_MS = 60_000;

/** Whether to reload for this error: only for a missing script, only online, and once a minute, so a script that is really gone never loops. */
export function shouldReload(
  error: unknown,
  { online, now, storage }: { online: boolean; now: number; storage: Pick<Storage, "getItem" | "setItem"> },
): boolean {
  const e = error as { name?: string; message?: string } | undefined;
  if (!online || !STALE_CHUNK.test(`${e?.name ?? ""} ${e?.message ?? ""}`)) return false;
  try {
    if (now - Number(storage.getItem(KEY) ?? 0) < AGAIN_MS) return false;
    storage.setItem(KEY, String(now));
    return true;
  } catch {
    return false; // Nothing would stop it from reloading again and again.
  }
}

/** Reloads the page when `error` is a missing script. Returns whether it did. */
export function reloadIfStale(error: unknown): boolean {
  let storage: Storage;
  try {
    storage = sessionStorage;
  } catch {
    return false;
  }
  if (!shouldReload(error, { online: navigator.onLine, now: Date.now(), storage })) return false;
  location.reload();
  return true;
}

/** Missing scripts outside React: a menu or a chart that loads when it is first opened. */
export function watchStaleChunks() {
  addEventListener("unhandledrejection", (e) => void reloadIfStale(e.reason));
  addEventListener("error", (e) => void reloadIfStale(e.error));
}
