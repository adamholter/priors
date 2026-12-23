import type { Snapshot } from "@/data/types";
import { computeIndex, PAGE_VIEW, rankingRows, type IndexConfig } from "@/engine";
import { mergeImports } from "./import-merge";
import { summaryOf } from "./site-meta";

export interface Standings { summary?: string; leaders: { id: string; name: string; score: number }[] }
/** Enough for every published page's main tab and some links; the oldest goes first. */
const KEEP = 500;
const kept = new WeakMap<Snapshot, Map<string, Standings>>();

/**
 * Who leads one index of a published page, and the sentence that says so. Scoring takes most of the time a profile page needs, so each answer is
 * kept for as long as the snapshot is. The key is everything the answer is made from, so an edit is never answered with the page as it was.
 */
export function profileStandings(snapshot: Snapshot, imports: Parameters<typeof mergeImports>[1], index: IndexConfig): Standings {
  const known = kept.get(snapshot) ?? kept.set(snapshot, new Map()).get(snapshot)!, key = JSON.stringify([imports, index]), had = known.get(key);
  if (had) return had;
  const result = computeIndex(mergeImports(snapshot, imports).snapshot, { ...index, variants: "all" }, PAGE_VIEW);
  const made = { summary: summaryOf(result, index), leaders: rankingRows(result.ranked, index).slice(0, 10).map((r) => ({ id: r.model.id, name: r.model.name, score: r.score })) };
  if (known.size >= KEEP) known.delete(known.keys().next().value!);
  known.set(key, made);
  return made;
}
