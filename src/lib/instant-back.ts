import type { ServerResponse } from "node:http";

/** What Next answers a page drawn per request with. `no-store` also stops the browser from keeping the page as it was for Back. */
const NEXT_DEFAULT = "private, no-cache, no-store, max-age=0, must-revalidate";
/** Still never stored by the CDN, still checked again on a normal visit, but Back brings the page back as it was left. */
export const RESTORABLE = "private, no-cache";
/** Pages about an account or a form being filled in, and everything that is not a page. These keep Next's answer. */
const KEEP = /^\/(?:api|ingest|mcp|_next|admin|sign-in|claim|rank|settings|import|request|benchmarks\/claim)(?:\/|$)/;

/** The Cache-Control for a response, given the one Next is about to send. */
export function restorable(value: unknown, method: string | undefined, url: string | undefined, rsc: boolean): unknown {
  if (value !== NEXT_DEFAULT || rsc || (method !== "GET" && method !== "HEAD") || !url) return value;
  const [path, query = ""] = url.split("?");
  // An owner's page opened for editing is read again, never restored half edited.
  return KEEP.test(path) || new URLSearchParams(query).has("edit") ? value : RESTORABLE;
}

/**
 * `headers()` in next.config.ts cannot do this on Vercel: the header a function sends wins over the config's. It did work under `next start`,
 * so for months the setting looked right locally while every live page was reloaded on Back.
 */
export function letBackRestore(proto: ServerResponse) {
  const set = proto.setHeader;
  proto.setHeader = function (name, value) {
    if (name.length === 13 && name.toLowerCase() === "cache-control")
      value = restorable(value, this.req?.method, this.req?.url, this.req?.headers.rsc !== undefined) as string;
    return set.call(this, name, value);
  };
}
