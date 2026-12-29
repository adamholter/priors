import type { Snapshot } from "@/data/types";
import { computeIndex, PAGE_VIEW, rankingRows, type IndexConfig } from "@/engine";

export type Leader = { labId: string; name: string };

const cache = new WeakMap<Snapshot, Map<string, Leader[]>>(),
  KEEP = 100;

/**
 * What a mix's leaders depend on: every setting but its id and name, so a new config field counts by default.
 * Pass the config as it is scored, with the visitor's plan and reset choices applied.
 */
export const leadersKey = (config: IndexConfig) => JSON.stringify({ ...config, id: undefined, name: undefined });

/** The leaders already worked out for this key on this snapshot. */
export const knownLeaders = (snapshot: Snapshot, key: string) => cache.get(snapshot)?.get(key);

/** Scores the mix and keeps its three leading models. `open` is how many mixes are being compared: that many always fit, so none pushes another out. */
export function scoreLeaders(snapshot: Snapshot, config: IndexConfig, open = 1): Leader[] {
  let top: Leader[] = [];
  if (Object.values(config.weights).some((w) => w > 0))
    try {
      const r = computeIndex(snapshot, { ...config, variants: "all" }, PAGE_VIEW);
      top = rankingRows(r.ranked, config)
        .slice(0, 3)
        .map((x) => ({ labId: x.model.labId, name: x.model.name }));
    } catch {
      /* a mix that cannot be scored has no leaders to show */
    }
  const kept = cache.get(snapshot) ?? cache.set(snapshot, new Map()).get(snapshot)!;
  kept.set(leadersKey(config), top);
  if (kept.size > Math.max(KEEP, open)) kept.delete(kept.keys().next().value!);
  return top;
}
