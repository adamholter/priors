import type { Snapshot } from "../data/types";
import { computeIndex, DATA_PAGE_VIEW, strictnessOf, type IndexConfig, type IndexResult } from "../engine";
import { defaultScoreMix } from "../onboarding/defaults";

/**
 * Today's leading models, and keeping them on a ranking. A model is ranked when scores cover half of the mix (the strictness), so a mix of
 * many benchmarks, older ones among them, drops exactly the newest models: with every Artificial Analysis benchmark picked, Opus 5.6 and
 * Sonnet 5.6 were gone without a word.
 */
const LEADERS = 8;
/** Below this share of the mix a model has too little behind its score to be offered. */
const FLOOR = 20;

const cache = new WeakMap<Snapshot, string[]>();
/** The models the opening ranking shows first. */
export function leaders(snapshot: Snapshot): string[] {
  let ids = cache.get(snapshot);
  if (!ids)
    cache.set(
      snapshot,
      (ids = [
        ...new Set(
          computeIndex(snapshot, { ...defaultScoreMix(snapshot), variants: "all" }, DATA_PAGE_VIEW).ranked.map(
            (r) => r.model.id,
          ),
        ),
      ].slice(0, LEADERS)),
    );
  return ids;
}

/** Leading models a ranking leaves out only because too little of its mix has tested them, each with the share (in percent) that has. `hidden`: models the visitor hid. */
export function leadersLeftOut(
  snapshot: Snapshot,
  result: Pick<IndexResult, "ranked" | "excluded" | "autoHidden">,
  hidden: ReadonlySet<string> = new Set(),
): { id: string; name: string; share: number }[] {
  if (!result.excluded.length) return [];
  const there = new Set([...result.ranked.map((r) => r.model.id), ...result.autoHidden, ...hidden]),
    left = new Map<string, { id: string; name: string; share: number }>();
  for (const r of result.excluded) {
    const share = r.measuredShare * 100;
    if (
      r.reason === "coverage" &&
      !there.has(r.model.id) &&
      share >= FLOOR &&
      share > (left.get(r.model.id)?.share ?? 0)
    )
      left.set(r.model.id, { id: r.model.id, name: r.model.name, share });
  }
  return left.size ? leaders(snapshot).flatMap((id) => left.get(id) ?? []) : [];
}

/** The ranking with those models in: the strictness goes down to what they have, and what a model was not tested on is estimated, so a few hard benchmarks don't sink it. */
export function withLeaders(
  snapshot: Snapshot,
  config: IndexConfig,
  result: Pick<IndexResult, "ranked" | "excluded" | "autoHidden"> = computeIndex(snapshot, {
    ...config,
    variants: "all",
  }),
): IndexConfig {
  const left = leadersLeftOut(snapshot, result);
  return left.length
    ? {
        ...config,
        strictness: Math.min(strictnessOf(config), ...left.map((m) => Math.floor(m.share))),
        estimateMissing: true,
      }
    : config;
}
