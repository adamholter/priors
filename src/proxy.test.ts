import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch as matches } from "next/experimental/testing/server";
import { expect, it } from "vitest";
import { config } from "./proxy";
import { SIGNED_IN } from "./lib/known-visitor";

const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => path.join("src", f));
const source = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
const resolve = (from: string, to: string) => {
  const base = to.startsWith("@/") ? path.join("src", to.slice(2)) : to.startsWith(".") ? path.join(path.dirname(from), to) : null;
  return base && [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base].find((f) => source.has(f) && existsSync(f));
};
/** Routes whose code reaches Clerk's server helpers. Client modules are left out: they hold no session on the server. */
function readsSession(file: string, seen = new Set<string>()): boolean {
  if (seen.has(file)) return false;
  seen.add(file);
  const code = source.get(file)!;
  if (/^\s*["']use client["']/.test(code)) return false;
  if (/from ["']@clerk\/nextjs\/server["']/.test(code)) return true;
  return [...code.matchAll(/(?:from|import\()\s*["']([^"']+)["']/g)].some((m) => { const next = resolve(file, m[1]); return !!next && readsSession(next, seen); });
}
const run = (url: string, cookie = "__session=x") => matches({ config, nextConfig: {}, url, cookies: Object.fromEntries(cookie.split("; ").filter(Boolean).map((c) => c.split("="))) });

// `auth()` throws where the proxy did not run, and /rank would swallow that and forget a returning account's mix.
it("runs on every route that reads the session on the server", () => {
  const routes = files.filter((f) => /^src\/app\/.*(?:page|route|layout)\.tsx?$/.test(f) && readsSession(f));
  expect(routes.length).toBeGreaterThanOrEqual(5);
  for (const f of routes) expect({ route: f, runs: run(path.dirname(f).replace(/^src\/app/, "").replace(/\[[^\]]+\]/g, "x") || "/") }).toEqual({ route: f, runs: true });
});
it("stays out of the way of pages the CDN serves", () => {
  for (const url of ["/", "/builder", "/models", "/models/gpt-5", "/benchmarks", "/benchmarks/arena-text", "/labs", "/explore", "/api/snapshot", "/api/search"]) expect({ url, runs: run(url) }).toEqual({ url, runs: false });
});
it("runs on /rank only for a visitor with a session", () => {
  expect(config.matcher[0]).toEqual({ source: "/rank", has: SIGNED_IN });
  for (const cookie of ["a=1; __session=x", "__session_ab12=x", "__client_uat=1766400000", "b=2; __client_uat_ab12=17"]) expect({ cookie, runs: run("/rank", cookie) }).toEqual({ cookie, runs: true });
  for (const cookie of ["", "__client_uat=0", "priors:mix=x", "not__session=x"]) expect({ cookie, runs: run("/rank", cookie) }).toEqual({ cookie, runs: false });
});
