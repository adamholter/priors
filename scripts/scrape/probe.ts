/**
 * Asks the publisher whether anything a source read last time changed: each recorded URL again, conditionally
 * (If-None-Match / If-Modified-Since) where the server gave validators, else by comparing body hashes.
 * Any doubt (a timeout, a different status, a different body) counts as changed, so the source is scraped.
 */
import { sha, type Input } from "./fetch-record";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const PER_HOST = 4;
const active = new Map<string, number>();
const waiting = new Map<string, (() => void)[]>();

async function slot<T>(host: string, fn: () => Promise<T>): Promise<T> {
  while ((active.get(host) ?? 0) >= PER_HOST) await new Promise<void>((r) => (waiting.get(host) ?? waiting.set(host, []).get(host)!).push(r));
  active.set(host, (active.get(host) ?? 0) + 1);
  try { return await fn(); } finally {
    active.set(host, active.get(host)! - 1);
    waiting.get(host)?.shift()?.();
  }
}

export interface ProbeStats { requests: number; notModified: number; bytes: number }
export const probeStats: ProbeStats = { requests: 0, notModified: 0, bytes: 0 };

/** A content-hashed file (a build's `app.3d89...e990.js`, Vite's `index-CD1Jl5Tt.js`): it cannot change, only the page naming it. */
export function immutableUrl(url: string): boolean {
  const name = url.split(/[?#]/)[0].split("/").pop() ?? "";
  if (/[.-][a-f0-9]{16,}\.[a-z0-9]+$/i.test(name)) return true;
  const vite = name.match(/-([A-Za-z0-9_]{8})\.(m?js|css|json|wasm)$/)?.[1];
  return !!vite && /[A-Z]/.test(vite) && /[0-9]/.test(vite);
}

/** Bytes a probe of these inputs downloads at most: bodies the server gives no validators for. */
export const probeBytes = (inputs: Input[]) => inputs.filter((i) => !i.etag && !i.lastModified && !immutableUrl(i.url)).reduce((n, i) => n + i.bytes, 0);

/** Whether this input answers differently now. Validators refreshed in place when the body is the same. */
export async function inputChanged(input: Input, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<boolean> {
  const host = (() => { try { return new URL(input.url).host; } catch { return ""; } })();
  return slot(host, async () => {
    probeStats.requests++;
    const headers: Record<string, string> = { "user-agent": UA, accept: "*/*" };
    const plain = !input.hash.startsWith("status ");
    if (plain && input.etag) headers["if-none-match"] = input.etag;
    if (plain && input.lastModified) headers["if-modified-since"] = input.lastModified;
    let res: Response;
    if (signal?.aborted) return false;
    try { res = await fetchImpl(input.url, { headers, redirect: "follow", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) }); } catch { return !signal?.aborted && input.hash !== "status 0"; }
    if (res.status === 304) { probeStats.notModified++; await res.body?.cancel(); return !plain; }
    if (!res.ok) { await res.body?.cancel(); return input.hash !== `status ${res.status}`; }
    let body: Buffer;
    try { body = Buffer.from(await res.arrayBuffer()); } catch { return !signal?.aborted; }
    probeStats.bytes += body.length;
    if (sha(body) !== input.hash) return true;
    // Same bytes: keep the newer validators so the next probe can be a 304.
    const etag = res.headers.get("etag"), lm = res.headers.get("last-modified");
    if (etag) input.etag = etag;
    if (lm) input.lastModified = lm;
    return false;
  });
}

/** True when any input changed. The first input (usually the page or list naming the rest) is asked alone; the rest
 *  together, abandoned as soon as one differs. Content-hashed files are skipped. */
export async function sourceChanged(inputs: Input[], fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!inputs.length) return true;
  const live = inputs.filter((i) => !immutableUrl(i.url));
  if (!live.length) return false;
  if (await inputChanged(live[0], fetchImpl).catch(() => true)) return true;
  const rest = live.slice(1);
  if (!rest.length) return false;
  const stop = new AbortController();
  return new Promise<boolean>((resolve) => {
    let left = rest.length;
    const hit = () => { stop.abort(); resolve(true); };
    for (const i of rest) inputChanged(i, fetchImpl, stop.signal).then((c) => { if (c) hit(); else if (--left === 0) resolve(false); }, hit);
  });
}
