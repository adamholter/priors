import { afterEach, expect, it, vi } from "vitest";
import config from "./next.config";

afterEach(() => vi.unstubAllEnvs());
it.each(["VERCEL", "PRIORS_CLOUDFLARE"])("keeps intro cards on data-live when %s is enabled", async (key) => {
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("PRIORS_CLOUDFLARE", "");
  vi.stubEnv(key, "1");
  expect(await config.rewrites!()).toMatchObject({
    beforeFiles: expect.arrayContaining([
      expect.objectContaining({
        source: "/intro/:file([a-z0-9-]+\\.png)",
        destination: "https://raw.githubusercontent.com/adamholter/priors/data-live/public/intro/:file",
      }),
    ]),
  });
  expect(config.skipTrailingSlashRedirect).toBe(true);
});
it("sends no-framing and nosniff headers on every page", async () => {
  const site = (await config.headers!()).find((h) => h.source === "/:path*");
  expect(site?.headers).toEqual(
    expect.arrayContaining([
      { key: "Content-Security-Policy", value: expect.stringContaining("frame-ancestors 'self'") },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ]),
  );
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
  const headers = (path: string) =>
    Object.fromEntries((rules.find((r) => r.source === path)?.headers ?? []).map((h) => [h.key, h.value]));
  const site = headers("/:path*");
  expect(site["Content-Security-Policy"].split("; ")).toEqual(
    expect.arrayContaining(["base-uri 'none'", "object-src 'none'"]),
  );
  expect(site["Permissions-Policy"]).toContain("camera=()");
  expect(site["Permissions-Policy"]).toContain("microphone=()");
  expect(site["Permissions-Policy"]).toContain("geolocation=()");
  for (const path of ["/api/admin", "/api/agent", "/api/assistant/:path*", "/api/tools/:tool", "/mcp"]) {
    expect(headers(path)["Cache-Control"]).toContain("no-store");
  }
  expect(headers("/models")["Vercel-CDN-Cache-Control"]).toContain("public");
  expect(config.poweredByHeader).toBe(false);
});
