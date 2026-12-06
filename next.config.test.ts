import { afterEach, expect, it, vi } from "vitest";
import config from "./next.config";

afterEach(() => vi.unstubAllEnvs());
it.each(["VERCEL", "PRIORS_CLOUDFLARE"])("keeps intro cards on data-live when %s is enabled", async key => {
  vi.stubEnv("VERCEL", ""); vi.stubEnv("PRIORS_CLOUDFLARE", ""); vi.stubEnv(key, "1");
  expect(await config.rewrites!()).toMatchObject({ beforeFiles: [{ source: "/intro/:file([a-z0-9-]+\\.png)", destination: "https://raw.githubusercontent.com/adamholter/priors/data-live/public/intro/:file" }] });
  expect(config.skipTrailingSlashRedirect).toBe(true);
});
it("sends no-framing and nosniff headers on every page", async () => {
  const site = (await config.headers!()).find((h) => h.source === "/:path*");
  expect(site?.headers).toEqual(expect.arrayContaining([{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "X-Content-Type-Options", value: "nosniff" }]));
});
