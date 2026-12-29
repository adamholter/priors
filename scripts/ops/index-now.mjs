#!/usr/bin/env node
/**
 * Tells Bing, and the engines that share its list (DuckDuckGo reads Bing's index), which pages gained a result since yesterday, so a new
 * benchmark is searchable in hours instead of whenever they next crawl. The key is public by design: it only proves the sender can put
 * a file on the site (public/<key>.txt). Google does not take part; it reads the sitemap.
 *
 * Usage: node scripts/ops/index-now.mjs [--all] [--dry]
 */
const SITE = "https://mypriors.com",
  KEY = "f3a1c7d2b95e4a08896d1e7c40b2fa63",
  DAY = 86_400_000;
const all = process.argv.includes("--all"),
  since = new Date(Date.now() - DAY).toISOString().slice(0, 10);
const xml = await (await fetch(`${SITE}/sitemap.xml`, { signal: AbortSignal.timeout(30_000) })).text();
const pages = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
  url: m[1].match(/<loc>([^<]+)/)?.[1].replace(/&amp;/g, "&"),
  day: m[1].match(/<lastmod>([^<]{10})/)?.[1] ?? "",
}));
const urlList = pages.filter((p) => p.url && (all || p.day >= since)).map((p) => p.url);
console.log(`IndexNow: ${urlList.length} of ${pages.length} pages`);
if (!urlList.length || process.argv.includes("--dry")) process.exit(0);
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(SITE).host, key: KEY, urlList }),
  signal: AbortSignal.timeout(30_000),
});
console.log(`IndexNow answered ${res.status}`);
process.exit(res.ok ? 0 : 1);
