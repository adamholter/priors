/**
 * Records what each source read while it ran, so a later run can ask the publisher "changed?" instead of re-scraping
 * (scripts/scrape/probe.ts). A source's result is a function of the bodies it fetched, so when every recorded URL
 * answers 304 or the same bytes, its cached result still holds.
 *
 * A source is only probeable when everything it read can be asked again exactly: plain GETs, no credentials, no
 * browser, no local files, the same URLs as its previous run. Anything else is scraped on a timer instead (source-cache.ts).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";

/** One GET a source made. `hash` is of the body, or `status <code>` for an answer that was not 2xx (a source may read a 404 as "not published yet"). */
export interface Input { url: string; etag?: string; lastModified?: string; hash: string; bytes: number }
export interface Recording { inputs: Map<string, Input>; unprobeable: Set<string> }

const store = new AsyncLocalStorage<Recording>();
/** Query parameters that may hold a secret, or make a URL unique to this moment: such a URL is never written down. */
const SECRET_PARAM = /(^|_|-)(key|token|secret|sig|signature|auth|password|session|cookie|expires|t|ts|time|timestamp|nonce|cb|_)$/i;
const CREDENTIAL_HEADER = /^(authorization|cookie|x-api-key|api-key|x-auth-token|proxy-authorization)$/i;

export const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex").slice(0, 32);

/** Runs `fn` with a fresh recording and returns both. Nested fetches (harness or global) land in it. */
export async function recording<T>(fn: () => Promise<T>): Promise<{ value: T; rec: Recording }> {
  installFetchRecorder();
  const rec: Recording = { inputs: new Map(), unprobeable: new Set() };
  const value = await store.run(rec, fn);
  return { value, rec };
}

/** Marks the running source as not askable again (a browser page, a local file). */
export function markUnprobeable(reason: string) { store.getStore()?.unprobeable.add(reason); }

function headerList(h: HeadersInit | undefined): [string, string][] {
  if (!h) return [];
  if (h instanceof Headers) return [...h.entries()];
  return Array.isArray(h) ? h.map(([k, v]) => [k, v] as [string, string]) : Object.entries(h);
}

export function unsafeUrl(url: string): boolean {
  try { return [...new URL(url).searchParams.keys()].some((k) => SECRET_PARAM.test(k)); } catch { return true; }
}

let wrapper: typeof fetch | undefined;
/** Wraps whatever fetch is current (a test may have replaced it since the last wrap). */
function installFetchRecorder() {
  if (wrapper && globalThis.fetch === wrapper) return;
  const original = globalThis.fetch;
  globalThis.fetch = wrapper = async function recordedFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const rec = store.getStore();
    if (!rec) return original(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const headers = [...headerList(input instanceof Request ? input.headers : undefined), ...headerList(init?.headers)];
    if (method !== "GET" && method !== "HEAD") rec.unprobeable.add(`${method} ${new URL(url).host}`);
    if (headers.some(([k]) => CREDENTIAL_HEADER.test(k))) rec.unprobeable.add(`credentials for ${new URL(url).host}`);
    if (unsafeUrl(url)) rec.unprobeable.add(`one-off or secret URL on ${new URL(url).host}`);
    let res: Response;
    try { res = await original(input, init); } catch (e) {
      if (method === "GET" && !unsafeUrl(url)) rec.inputs.set(url, { url, hash: "status 0", bytes: 0 });
      throw e;
    }
    if (method !== "GET") return res;
    if (!res.ok) {
      if (!unsafeUrl(url)) rec.inputs.set(url, { url, hash: `status ${res.status}`, bytes: 0 });
      return res;
    }
    const body = Buffer.from(await res.arrayBuffer());
    if (!unsafeUrl(url)) {
      rec.inputs.set(url, { url, hash: sha(body), bytes: body.length,
        ...(res.headers.get("etag") ? { etag: res.headers.get("etag")! } : {}),
        ...(res.headers.get("last-modified") ? { lastModified: res.headers.get("last-modified")! } : {}) });
    }
    const copy = new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    Object.defineProperty(copy, "url", { value: res.url });
    Object.defineProperty(copy, "redirected", { value: res.redirected });
    return copy;
  } as typeof fetch;
}
