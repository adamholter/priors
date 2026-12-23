import { coreVersion } from "./scripts/core-version";
import type { NextConfig } from "next";
import { storageHosts } from "./src/lib/avatar";
import { CRAWLER_PARAM, FROM_BROWSER, FROM_CRAWLER } from "./src/lib/crawlers";
import { KNOWN_VISITOR, MINE_PARAM } from "./src/lib/known-visitor";

/** Pages that answer a crawler with a smaller body or an added summary, and every browser alike. */
const CRAWLED = ["/", "/builder", "/labs/:id", "/models/:id", "/benchmarks/:id((?!claim$)[^/]+)"];

const nextConfig: NextConfig = {
  env: { PRIORS_CORE_VERSION: coreVersion() },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  typedRoutes: true,
  // tsc already runs in `npm run ci` and beside the build in `build:checked` (Vercel, pre-push); next build repeating it cost ~15s a deploy.
  typescript: { ignoreBuildErrors: true },
  serverExternalPackages: ["@resvg/resvg-js"],
  ...(process.env.PRIORS_CLOUDFLARE === "1" ? {
    turbopack: { resolveAlias: { "@/lib/rasterize": "./src/lib/rasterize-cloudflare.ts" } },
  } : {}),
  // Profile photos stored in Convex, for `avatarSrc` (src/lib/avatar.ts). Only our own deployments: the resizer must not fetch anyone's images.
  images: {
    remotePatterns: storageHosts().map(hostname => ({ protocol: "https" as const, hostname, port: "", pathname: "/api/storage/*", search: "" })),
    maximumRedirects: 0,
    maximumResponseBody: 8 * 1024 * 1024, // Match the upload limit in convex/http.ts.
    minimumCacheTTL: 3600,
  },
  poweredByHeader: false,
  devIndicators: false,
  // PostHog posts to trailing-slash endpoints through /ingest (src/app/ingest); don't redirect them.
  skipTrailingSlashRedirect: true,
  // The scrape publishes the intro cards it renders to the repo's data-live branch, so production serves them from
  // there rather than from the build.
  async rewrites() {
    const crawlers = CRAWLED.flatMap(source => FROM_CRAWLER.map(who => ({ source, ...who, destination: `${source.replace(/\(.*/, "")}?${CRAWLER_PARAM}=1` })));
    // /rank opens on a visitor's own mix or page when it knows one. They get an address of their own, so the CDN's copy is only ever the plain page.
    // /compare and /3d open on it too when the address names no ranking: a known visitor's copy leaves out the starter the others get.
    const mine = KNOWN_VISITOR.flatMap(has => [{ source: "/rank", has: [has], destination: `/rank?${MINE_PARAM}=1` },
      ...["/compare", "/3d"].map(source => ({ source, has: [has], missing: ["a", "b"].map(key => ({ type: "query" as const, key })), destination: `${source}?${MINE_PARAM}=1` }))]);
    if (!process.env.VERCEL && process.env.PRIORS_CLOUDFLARE !== "1") return { beforeFiles: [...crawlers, ...mine], afterFiles: [], fallback: [] };
    return { beforeFiles: [...crawlers, ...mine, { source: "/intro/:file([a-z0-9-]+\\.png)", destination: "https://raw.githubusercontent.com/adamholter/priors/data-live/public/intro/:file" }], afterFiles: [], fallback: [] };
  },
  async redirects() {
    // Legacy routes and common URL guesses redirected cleanly.
    return [
      { source: "/history", destination: "/", permanent: true },
      { source: "/model-finder", destination: "/explore", permanent: true },
      { source: "/subscriptions", destination: "/subsidies", permanent: true },
      { source: "/methods/subsidies", destination: "/subsidies", permanent: false },
      { source: "/models/:id/benchmarks", destination: "/models/:id?tab=benchmarks", permanent: false },
      { source: "/model/:path*", destination: "/models/:path*", permanent: false },
      { source: "/benchmark/:path*", destination: "/benchmarks/:path*", permanent: false },
      { source: "/leaderboard", destination: "/", permanent: false },
    ];
  },
  async headers() {
    // The same for every visitor, so the CDN keeps them: a copy up to an hour old is served at once while the next is made, and a data publish drops
    // it (the tag). /explore and /models are asked for again right after a publish (scripts/ops/daily-scrape.sh), so visitors do not wait for the first render.
    const kept = (fresh: number) => [{ key: "Vercel-CDN-Cache-Control", value: `public, s-maxage=${fresh}, stale-while-revalidate=3600` }, { key: "Vercel-Cache-Tag", value: "priors-data" }];
    // In place of Next's `no-store`, which stops browsers from restoring the page as it was on Back. Nothing in these responses is private.
    const restorable = { key: "Cache-Control", value: "private, no-cache" };
    // Only a browser's copy of these is stored, and `rewrites()` sends crawlers to an address of their own, so neither is handed the other's.
    const shared = CRAWLED.map(source => ({ source, ...FROM_BROWSER, headers: [...kept(60), restorable] }));
    // Rendered from the address and the public data alone, for every visitor alike.
    const open = ["/compare", "/3d", "/priorsbench", "/methods/scoring", "/benchmarks/claim", "/models/:id/compare", "/support"].map(source => ({ source, headers: [...kept(60), restorable] }));
    const rank = { source: "/rank", missing: KNOWN_VISITOR, headers: kept(60) };
    const site = [
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'none'; object-src 'none'" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ];
    // Include error responses. The public GET /api/tools catalog and data feeds keep their own caching.
    const privateRoutes = ["/admin", "/sign-in/:path*", "/claim", "/api/admin", "/api/agent", "/api/assistant/:path*", "/api/chart-agent", "/api/feedback", "/api/tools/:tool", "/mcp"];
    const noStore = privateRoutes.map(source => ({ source, headers: [
      { key: "Cache-Control", value: "private, no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ] }));
    return [{ source: "/:path*", headers: site }, ...noStore, ...shared, ...open, rank, { source: "/labs", headers: [...kept(60), restorable] }, { source: "/subsidies", headers: kept(300) }, { source: "/explore", headers: kept(60) }, { source: "/models", headers: [...kept(60), restorable] }, { source: "/benchmarks", headers: [...kept(60), restorable] }, { source: "/sitemap", headers: kept(300) }, { source: "/logos/:file([a-z0-9-]+\\.(?:png|svg))", headers: [{ key: "Cache-Control", value: "public, max-age=86400, s-maxage=604800" }] }, { source: "/intro/:file([a-z0-9-]+\\.png)", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Cache-Control", value: "public, max-age=300, s-maxage=300" }] }];
  },
  outputFileTracingIncludes: {
    // Page cards draw lab logos and the support page's photo (src/lib/og-kit.ts, og-pages.ts).
    "/og": ["./src/lib/og-fonts/*", "./public/logos/*"],
    "/og/\\[card\\]": ["./src/lib/og-fonts/*", "./public/logos/*", "./public/support/adam.jpg"],
    "/og/compare": ["./src/lib/og-fonts/*", "./public/logos/*"],
    "/labs/\\[id\\]/opengraph-image": ["./src/lib/og-fonts/*", "./public/logos/*"],
    "/api/history": ["./data/snapshots/????-??-??.json.gz", "./data/snapshots/history.bin.gz"],
    "/\\[handle\\]/opengraph-image": ["./src/lib/og-fonts/*"],
  },
};

export default nextConfig;
