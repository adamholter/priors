/**
 * Side data the build reads that is not a benchmark: free tiers, plan resets, speed tiers, OpenRouter's listing dates.
 * Their readers fetch as they please (through a ScrapeContext, or `fetch` itself for Artificial Analysis's data files),
 * so the fetches are what is remembered: inside `inSide(name, mode, fn)` every request `fn` makes is, in "refresh",
 * sent and kept in the source cache, and in "cache" answered from what was kept, with no request. The scheduled job
 * refreshes with its live sources and replays in between (job.ts), so an ordinary build touches no network.
 *   <cache dir>/side/<name>/index.json   { at, entries: { "<method> <url>": { status, file } } }
 *   <cache dir>/side/<name>/<hash>.bin   one body each
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sha } from "./fetch-record";
import { atomicWrite, cacheDir } from "./source-cache";

interface Entry {
  status: number;
  file?: string;
  type?: string;
}
interface Index {
  at: number;
  entries: Record<string, Entry>;
}
interface Scope {
  dir: string;
  live: boolean;
  index: Index;
}
const scopes = new AsyncLocalStorage<Scope>();
const dirOf = (name: string) => path.join(cacheDir(), "side", name);
const loadIndex = (dir: string): Index | undefined => {
  try {
    return JSON.parse(readFileSync(path.join(dir, "index.json"), "utf8")) as Index;
  } catch {
    return undefined;
  }
};

let wrapper: typeof fetch | undefined;
function install() {
  if (wrapper && globalThis.fetch === wrapper) return;
  const next = globalThis.fetch;
  globalThis.fetch = wrapper = async function sideFetch(
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> {
    const scope = scopes.getStore();
    if (!scope) return next(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const key = `${method} ${url}${typeof init?.body === "string" ? ` ${init.body}` : ""}`;
    if (!scope.live) {
      const e = scope.index.entries[key];
      // Not read at the last refresh, or it failed then: an answer that fails at once. (A 5xx would be retried with waits, to the same end.)
      if (!e || !e.file || e.status === 429 || e.status >= 500)
        return new Response("", { status: 404, statusText: "not in the side-data cache" });
      return new Response(readFileSync(path.join(scope.dir, e.file)), {
        status: e.status,
        headers: e.type ? { "content-type": e.type } : undefined,
      });
    }
    let res: Response;
    try {
      res = await next(input, init);
    } catch (e) {
      scope.index.entries[key] = { status: 599 };
      throw e;
    }
    const body = Buffer.from(await res.arrayBuffer()),
      file = `${sha(key)}.bin`;
    try {
      mkdirSync(scope.dir, { recursive: true });
      writeFileSync(path.join(scope.dir, file), body);
      scope.index.entries[key] = {
        status: res.status,
        file,
        ...(res.headers.get("content-type") ? { type: res.headers.get("content-type")! } : {}),
      };
    } catch {
      scope.index.entries[key] = { status: 599 };
    }
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } as typeof fetch;
}

/** Runs a side-data reader with its requests remembered ("refresh") or replayed ("cache"). The first read asks the network whatever the mode. */
export async function inSide<T>(name: string, mode: "refresh" | "cache", fn: () => Promise<T>): Promise<T> {
  install();
  const dir = dirOf(name),
    stored = loadIndex(dir),
    live = mode === "refresh" || !stored;
  const scope: Scope = { dir, live, index: live ? { at: Date.now(), entries: {} } : stored! };
  try {
    return await scopes.run(scope, fn);
  } finally {
    if (live) {
      try {
        atomicWrite(path.join(dir, "index.json"), JSON.stringify(scope.index));
      } catch {
        /* the next refresh writes it */
      }
    }
  }
}
