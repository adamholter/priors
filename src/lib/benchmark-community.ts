import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { countUses } from "./benchmark-uses";

/** What people make of each benchmark: stars, and how many published pages give it weight. Neither is part of the quality score. */
export interface Community {
  stars: Record<string, number>;
  uses: Map<string, number>;
}

const TTL_MS = 60_000;
let cached: { at: number; value: Promise<Community> } | undefined;

/**
 * Stars and page counts from Convex, kept for a minute per server instance so a benchmark's page does not ask on every view. Empty
 * without Convex or on failure. `ids`: the benchmarks to count stars for (the snapshot's), since Convex only answers for ids it is asked about.
 */
export function benchmarkCommunity(ids: string[]): Promise<Community> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return Promise.resolve({ stars: {}, uses: new Map() });
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const client = new ConvexHttpClient(url);
  let failed = false;
  const none =
    <T>(empty: T) =>
    () => {
      failed = true;
      return empty;
    };
  const value = Promise.all([
    client.query(api.benchmarkStars.counts, { ids }).catch(none<Record<string, number>>({})),
    client
      .query(api.profiles.benchmarkUses, {})
      // Until `npx convex deploy` has shipped benchmarkUses: production hides why a query failed, so any failure counts the pages here. Then delete this line.
      .catch(async () => countUses(await client.query(api.profiles.explore, {})))
      .catch(none<[string, number][]>([])),
  ]).then(([stars, uses]) => ({ stars, uses: new Map(uses) }));
  const entry = (cached = { at: Date.now(), value });
  // A failed lookup is not kept.
  void value.then(() => {
    if (failed && cached === entry) cached = undefined;
  });
  return value;
}
