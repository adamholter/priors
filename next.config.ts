import { coreVersion } from "./scripts/core-version";
import type { NextConfig } from "next";
import { storageHosts } from "./src/lib/avatar";
import { CORE_COOKIE, HASH_CHARS, HELD, WHOLE } from "./src/lib/core-delta";
import { BATON_PATH, FROM_BATON } from "./src/lib/api-notice";
import { CRAWLER_PARAM, FROM_BROWSER, FROM_CRAWLER } from "./src/lib/crawlers";

/** Pages that answer a crawler with a smaller body or an added summary, and every browser alike. */
const CRAWLED = ["/", "/builder", "/labs/:id", "/models/:id", "/benchmarks", "/benchmarks/:id((?!claim$)[^/]+)"];
/** Other addresses of this same site. Search engines had indexed all three and ranked them against each other. */
const OTHER_HOSTS = ["www.mypriors.com", "priors-sigma.vercel.app"];

const nextConfig: NextConfig = {
  env: { PRIORS_CORE_VERSION: coreVersion() },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  typedRoutes: true,
  // tsc already runs in `npm run ci` and beside the build in `build:checked` (Vercel, pre-push); next build repeating it cost ~15s a deploy.
  typescript: { ignoreBuildErrors: true },
  serverExternalPackages: ["@resvg/resvg-js"],
  ...(process.env.PRIORS_CLOUDFLARE === "1"
    ? {
        turbopack: {
          resolveAlias: {
            "@/lib/rasterize": "./src/lib/rasterize-cloudflare.ts",
            "@/lib/shrink-photo": "./src/lib/shrink-photo-cloudflare.ts",
          },
        },
      }
    : {}),
  // Profile photos stored in Convex, for `avatarSrc` (src/lib/avatar.ts). Only our own deployments: the resizer must not fetch anyone's images.
  images: {
    remotePatterns: storageHosts().map((hostname) => ({
      protocol: "https" as const,
      hostname,
      port: "",
      pathname: "/api/storage/*",
      search: "",
    })),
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
    const crawlers = CRAWLED.flatMap((source) =>
      FROM_CRAWLER.map((who) => ({ source, ...who, destination: `${source.replace(/\(.*/, "")}?${CRAWLER_PARAM}=1` })),
    );
    // A browser that has an earlier dataset asks for the usual address. Its cookie makes that the address of what changed since, which the CDN keeps apart.
    const changes = {
      source: "/api/snapshot",
      has: [
        { type: "query" as const, key: "view", value: "core" },
        { type: "query" as const, key: "packed", value: "2" },
        { type: "cookie" as const, key: CORE_COOKIE, value: `(?<held>[0-9a-f]{${HASH_CHARS}})` },
      ],
      missing: [WHOLE, HELD, "date"].map((key) => ({ type: "query" as const, key })),
      destination: `/api/snapshot?${HELD}=:held`,
    };
    const baton = { source: "/api/v1/status", ...FROM_BATON, destination: `/api/v1/status/${BATON_PATH}` };
    if (!process.env.VERCEL && process.env.PRIORS_CLOUDFLARE !== "1")
      return { beforeFiles: [...crawlers, changes, baton], afterFiles: [], fallback: [] };
    return {
      beforeFiles: [
        ...crawlers,
        changes,
        baton,
        {
          source: "/intro/:file([a-z0-9-]+\\.png)",
          destination: "https://raw.githubusercontent.com/adamholter/priors/data-live/public/intro/:file",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    // Legacy routes and common URL guesses redirected cleanly.
    return [
      // Pages only: an agent or a script set up with the old address keeps working.
      ...OTHER_HOSTS.map((host) => ({
        source: "/:path((?!api/|mcp|ingest/|_next/|\\.well-known/).*)",
        has: [{ type: "host" as const, value: host }],
        destination: "https://mypriors.com/:path",
        permanent: true,
      })),
      { source: "/history", destination: "/", permanent: true },
      // The docs replaced four pages. A browser keeps the `#` part, and `OLD_SECTIONS` in src/app/docs/topics.ts opens the right topic for it.
      { source: "/tools", destination: "/docs", permanent: true },
      { source: "/cli", destination: "/docs/agents", permanent: true },
      { source: "/skill", destination: "/docs/skill", permanent: true },
      { source: "/webhooks", destination: "/docs/webhooks", permanent: true },
      { source: "/model-finder", destination: "/explore", permanent: true },
      { source: "/subscriptions", destination: "/subsidies", permanent: true },
      { source: "/methods/subsidies", destination: "/subsidies", permanent: false },
      { source: "/models/:id/benchmarks", destination: "/models/:id?tab=benchmarks", permanent: false },
      { source: "/model/:path*", destination: "/models/:path*", permanent: false },
      { source: "/benchmark/:path*", destination: "/benchmarks/:path*", permanent: false },
      { source: "/leaderboard", destination: "/", permanent: false },
      // Two models side by side, in the shapes people and chatbots guess.
      { source: "/models/:a/compare/:b", destination: "/models/:a/compare?with=:b", permanent: false },
      ...["/models/compare", "/compare"].map((at) => ({
        source: `${at}/:a([^/]+)-vs-:b([^/]+)`,
        destination: "/models/:a/compare?with=:b",
        permanent: false,
      })),
    ];
  },
  async headers() {
    // The same for every visitor, so the CDN keeps them: a copy up to an hour old is served at once while the next is made, and a data publish drops
    // it (the tag). /explore and /models are asked for again right after a publish (scripts/ops/daily-scrape.sh), so visitors do not wait for the first render.
    const kept = (fresh: number) => [
      { key: "Vercel-CDN-Cache-Control", value: `public, s-maxage=${fresh}, stale-while-revalidate=3600` },
      { key: "Vercel-Cache-Tag", value: "priors-data" },
    ];
    // In place of Next's `no-store`, which stops browsers from restoring the page as it was on Back. Nothing in these responses is private.
    // On Vercel the header the page's function sends wins over this one: src/lib/instant-back.ts is what changes it there.
    const restorable = { key: "Cache-Control", value: "private, no-cache" };
    // Only a browser's copy of these is stored, and `rewrites()` sends crawlers to an address of their own, so neither is handed the other's.
    const shared = CRAWLED.map((source) => ({ source, ...FROM_BROWSER, headers: [...kept(60), restorable] }));
    const site = [
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'none'; object-src 'none'" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ];
    // Include error responses. The public GET /api/tools catalog and data feeds keep their own caching.
    const privateRoutes = [
      "/admin",
      "/sign-in/:path*",
      "/claim",
      "/api/admin",
      "/api/agent",
      "/api/assistant/:path*",
      "/api/chart-agent",
      "/api/feedback",
      "/api/tools/:tool",
      "/mcp",
    ];
    const noStore = privateRoutes.map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }));
    return [
      { source: "/:path*", headers: site },
      ...noStore,
      ...shared,
      { source: "/labs", headers: [...kept(60), restorable] },
      { source: "/methods/scoring", headers: [...kept(60), restorable] },
      { source: "/subsidies", headers: kept(300) },
      { source: "/explore", headers: kept(60) },
      { source: "/models", headers: [...kept(60), restorable] },
      { source: "/sitemap", headers: kept(300) },
      {
        source: "/logos/:file([a-z0-9-]+\\.(?:png|svg))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, s-maxage=604800" }],
      },
      {
        source: "/intro/:file([a-z0-9-]+\\.png)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cache-Control", value: "public, max-age=300, s-maxage=300" },
        ],
      },
    ];
  },
  // Finished days would be 190 MB of every function (Vercel's limit is 250): src/data/load.ts reads them from the repo instead.
  outputFileTracingExcludes: { "/**": ["./data/snapshots/????-??-??*.json.gz"] },
  outputFileTracingIncludes: {
    // Page cards draw lab logos and the support page's photo (src/lib/og-kit.ts, og-pages.ts).
    "/og": ["./src/lib/og-fonts/*", "./public/logos/*"],
    "/og/\\[card\\]": ["./src/lib/og-fonts/*", "./public/logos/*", "./public/support/adam.jpg"],
    "/og/compare": ["./src/lib/og-fonts/*", "./public/logos/*"],
    "/labs/\\[id\\]/opengraph-image": ["./src/lib/og-fonts/*", "./public/logos/*"],
    "/api/history": ["./data/snapshots/history.bin.gz"],
    "/\\[handle\\]/opengraph-image": ["./src/lib/og-fonts/*"],
  },
};

export default nextConfig;
