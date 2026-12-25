import { readCoreSnapshot } from "@/data/packed-snapshot";
import type { Snapshot } from "@/data/types";
import { cachedCoreSnapshot, FRESH_MS, nextOrder, rememberSnapshot } from "./snapshot-cache";

export { cachedCoreSnapshot, rememberSnapshot };

const CORE = "/api/snapshot?view=core&packed=2";
const CHANNEL = "priors:core-p2";
type Meta = { generatedAt: string; refreshing: boolean; canRefresh: boolean };
const pending = new Map<string, Promise<Snapshot>>();
let checking: Promise<Meta> | undefined;

function metadata() {
  return checking ??= fetch("/api/snapshot?view=meta", { cache: "no-store", signal: AbortSignal.timeout(15000) })
    .then(async r => {
      if (!r.ok) throw Error("Snapshot check failed");
      const data: Meta = await r.json();
      if (!data.generatedAt || !Number.isFinite(Date.parse(data.generatedAt))) throw Error("Invalid snapshot version");
      return data;
    }).finally(() => { checking = undefined; });
}

// Store one public packed response across tabs. Only reuse it after the server confirms the version.
async function update(version: string, cache?: Cache) {
  const hit = await cache?.match(CORE).catch(() => undefined);
  if (hit?.headers.get("X-Priors-Version") === version && Date.now() - Number(hit.headers.get("X-Priors-Time")) < FRESH_MS) {
    const snapshot = await readCoreSnapshot(hit).catch(() => null);
    if (snapshot?.generatedAt === version) return snapshot;
  }
  const response = await fetch(CORE + "&version=" + encodeURIComponent(version), { cache: "no-store", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error("Snapshot update failed");
  const copy = cache && response.clone();
  const snapshot = await readCoreSnapshot(response);
  if (snapshot.generatedAt !== version) throw Error("Snapshot version mismatch");
  if (cache && copy) {
    const stored = new Response(copy.body, { headers: { "X-Priors-Version": version, "X-Priors-Time": String(Date.now()), "Content-Type": "application/json" } });
    await cache.put(CORE, stored).catch(() => {});
  }
  return snapshot;
}

async function coordinatedUpdate(version: string) {
  let cache: Cache | undefined;
  try {
    if (navigator.locks) cache = await window.caches.open(CHANNEL);
  } catch { /* Private browsing or a restricted origin. */ }
  if (!cache) return update(version);
  let acquired = false;
  try {
    return await navigator.locks.request(CHANNEL, { signal: AbortSignal.timeout(65000) }, () => {
      acquired = true;
      return update(version, cache);
    });
  } catch (error) {
    if (acquired) throw error;
    return update(version);
  }
}

let usedPreload: string | undefined;
/** The page's own preload names the version it was drawn from, which the CDN keeps for a day. Used once per address, so a retry or a later load asks for the latest. */
async function fetchInitial() {
  const href = [...document.querySelectorAll(`link[rel="preload"][href^="${CORE}&version="]`)].at(-1)?.getAttribute("href");
  if (href && href !== usedPreload) {
    usedPreload = href;
    const response = await fetch(href);
    // 409: newer data was published after this HTML was made.
    if (response.status !== 409) return response;
  }
  return fetch(CORE);
}

export function loadCoreSnapshot(version = ""): Promise<Snapshot> {
  const hit = cachedCoreSnapshot(version);
  if (hit) return Promise.resolve(hit);
  const existing = pending.get(version);
  if (existing) return existing;
  const order = nextOrder();
  const request = version ? coordinatedUpdate(version) : fetchInitial().then(r => {
    if (!r.ok) throw Error("Could not load benchmark data.");
    return readCoreSnapshot(r);
  });
  const result = request.then(snapshot => rememberSnapshot(snapshot, order)).finally(() => pending.delete(version));
  pending.set(version, result);
  return result;
}

type Watch = {
  version: string; interval: number; immediate: boolean;
  onSnapshot: (snapshot: Snapshot) => void; onMeta?: (meta: Meta) => void; onError?: () => void;
};

export function watchSnapshot({ version, interval, immediate, onSnapshot, onMeta, onError }: Watch) {
  let disposed = false, running = false, failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let channel: BroadcastChannel | undefined;
  const active = () => !disposed && document.visibilityState === "visible" && navigator.onLine !== false;
  const schedule = () => {
    if (!active()) return;
    const retry = () => Math.min(600_000, Math.round(60_000 * 2 ** Math.min(failures - 1, 4) * (0.8 + Math.random() * 0.4)));
    timer = setTimeout(check, failures ? retry() : interval);
  };
  async function check() {
    clearTimeout(timer);
    if (!active() || running) return;
    running = true;
    try {
      const meta = await metadata();
      if (!active()) return;
      onMeta?.(meta);
      if (meta.generatedAt !== version) {
        const fresh = await loadCoreSnapshot(meta.generatedAt);
        if (!active()) return;
        version = fresh.generatedAt;
        onSnapshot(fresh);
        channel?.postMessage(version);
      }
      failures = 0;
    } catch { if (active()) { failures++; onError?.(); } }
    finally { running = false; schedule(); }
  }
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = ({ data }) => {
      if (typeof data === "string" && data !== version && Number.isFinite(Date.parse(data))) void check();
    };
  } catch { /* Polling works without cross-tab notifications. */ }
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  window.addEventListener("offline", check);
  if (immediate) void check(); else schedule();
  return () => {
    disposed = true;
    clearTimeout(timer);
    channel?.close();
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", check);
    window.removeEventListener("offline", check);
  };
}
