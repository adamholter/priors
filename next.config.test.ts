import { afterEach, expect, it, vi } from "vitest";
import config from "./next.config";

afterEach(() => vi.unstubAllEnvs());
it.each(["VERCEL", "PRIORS_CLOUDFLARE"])("keeps intro cards on data-live when %s is enabled", async key => {
  vi.stubEnv("VERCEL", ""); vi.stubEnv("PRIORS_CLOUDFLARE", ""); vi.stubEnv(key, "1");
  expect(await config.rewrites!()).toMatchObject({ beforeFiles: expect.arrayContaining([expect.objectContaining({ source: "/intro/:file([a-z0-9-]+\\.png)", destination: "https://raw.githubusercontent.com/adamholter/priors/data-live/public/intro/:file" })]) });
  expect(config.skipTrailingSlashRedirect).toBe(true);
});
it("sends no-framing and nosniff headers on every page", async () => {
  const site = (await config.headers!()).find((h) => h.source === "/:path*");
  expect(site?.headers).toEqual(expect.arrayContaining([{ key: "Content-Security-Policy", value: expect.stringContaining("frame-ancestors 'self'") }, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "X-Content-Type-Options", value: "nosniff" }]));
});

it("limits optimized photos to the configured storage paths and upload size", () => {
  const images = config.images!;
  expect(images.maximumRedirects).toBe(0);
  expect(images.maximumResponseBody).toBe(8 * 1024 * 1024);
  expect(images.remotePatterns?.length).toBeGreaterThan(0);
  for (const pattern of images.remotePatterns!) {
    expect(pattern).toMatchObject({ protocol: "https", port: "", pathname: "/api/storage/*", search: "" });
  }
});

it("limits browser capabilities and keeps private calls out of shared caches", async () => {
  const rules = await config.headers!();
  const headers = (path: string) => Object.fromEntries((rules.find(r => r.source === path)?.headers ?? []).map(h => [h.key, h.value]));
  const site = headers("/:path*");
  expect(site["Content-Security-Policy"].split("; ")).toEqual(expect.arrayContaining(["base-uri 'none'", "object-src 'none'"]));
  expect(site["Permissions-Policy"]).toContain("camera=()");
  expect(site["Permissions-Policy"]).toContain("microphone=()");
  expect(site["Permissions-Policy"]).toContain("geolocation=()");
  for (const path of ["/api/admin", "/api/agent", "/api/assistant/:path*", "/api/tools/:tool", "/mcp"]) {
    expect(headers(path)["Cache-Control"]).toContain("no-store");
  }
  expect(headers("/models")["Vercel-CDN-Cache-Control"]).toContain("public");
  expect(config.poweredByHeader).toBe(false);
});

it("gives a known visitor's /rank an address of its own, and keeps only the plain page", async () => {
  const rewrites = await config.rewrites!() as { beforeFiles: { source: string; has?: { type: string; key: string; value?: string }[]; destination: string }[] };
  const rule = rewrites.beforeFiles.find(r => r.source === "/rank")!, kept = (await config.headers!()).find(h => h.source === "/rank")!;
  expect(rule.destination).toBe("/rank?mine=1");
  // Whatever is not rewritten may be stored, so the two conditions have to be the same one.
  expect(kept.missing).toEqual(rule.has);
  const known = (cookie: string) => new RegExp(`^${rule.has![0].value}$`).test(cookie);
  for (const cookie of ["priors:mix=a", "x=1; priors%3Amix=a", "__session=t", "__session_ab=t", "__client_uat=17664", "y=2; __client_uat_ab=1"]) expect({ cookie, known: known(cookie) }).toEqual({ cookie, known: true });
  for (const cookie of ["", "__client_uat=0", "priors:mixture=1", "ph_x=1"]) expect({ cookie, known: known(cookie) }).toEqual({ cookie, known: false });
});
