/**
 * The CDN cache tag on every response built from the live snapshot. The scrape job purges it after it publishes new data
 * (scripts/ops/data-pointer.mjs purge), so a cached answer never outlives the data it was made from.
 */
export const DATA_CACHE_TAG = "priors-data";
export const DATA_TAG_HEADER = { "Vercel-Cache-Tag": DATA_CACHE_TAG } as const;
/** Names the publish an answer was made from, so the webhook watcher can tell a cached copy from before it. */
export const publishedHeader = (snapshot: { generatedAt: string } | null) =>
  snapshot ? { "X-Priors-Published": snapshot.generatedAt } : undefined;
