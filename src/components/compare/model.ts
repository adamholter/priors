/** Everything `/compare` draws for two rankings, worked out from the dataset: by the browser, or by the server for the pair the page opens on. */
import { columnsOf, observationsOf } from "@/data/columns";
import type { Snapshot } from "@/data/types";
import { biggestGaps, mixRows, pairUp, topOverlap, type MixRow, type Pair, type Placed } from "@/lib/compare";
import { PICKER_PRESETS } from "@/lib/compare-ref";
import { mergeImports } from "@/lib/import-merge";
import { choiceFromPreset, rankSide, type Choice } from "./choice";

export type Side = "a" | "b";
export interface Place { rank: number; of: number }
export interface CompareModel {
  /** The rows on screen: both lists' first `n`. */
  pa: Placed[]; pb: Placed[]; n: number;
  overlap: { shared: string[]; n: number }; gap?: Pair; mix: MixRow[];
  /** Both places of every model on screen. */
  pairs: Pair[];
  /** The models the two split on most. */
  movers: Pair[];
  /** Each mover's place on each weighted benchmark, read on each side's own data. */
  places: Record<Side, Record<string, Record<string, Place>>>;
  /** Benchmarks with a page of their own. */
  known: string[];
  labs: { id: string; name: string; color?: string }[];
}
/** The pair the page opens on for a visitor with no ranking, already compared, so it is in the page rather than behind the dataset. */
export interface CompareStart { presets: Choice[]; model: CompareModel; top: number }

export const bySide = (rows: MixRow[], side: Side) => rows.filter((r) => r[side] > 0).sort((x, y) => y[side] - x[side] || x.name.localeCompare(y.name));

/** Every model's place on one benchmark by its best result at any effort. Equal results share a place. */
function placesOn(snapshot: Snapshot, benchmarkId: string): Map<string, Place> {
  const low = snapshot.benchmarks.find((b) => b.id === benchmarkId)?.higherIsBetter === false, modelOf = columnsOf(snapshot).modelOf, best = new Map<string, number>();
  for (const o of observationsOf(snapshot, benchmarkId)) {
    const id = modelOf.get(o.variantId) ?? o.variantId.split("@")[0], had = best.get(id);
    if (had === undefined || (low ? o.value < had : o.value > had)) best.set(id, o.value);
  }
  const sorted = [...best].sort((x, y) => (low ? x[1] - y[1] : y[1] - x[1])), out = new Map<string, Place>();
  let rank = 0;
  sorted.forEach(([id, v], i) => { if (!i || v !== sorted[i - 1][1]) rank = i + 1; out.set(id, { rank, of: sorted.length }); });
  return out;
}

export function compareModel(snapshot: Snapshot, a: Choice, b: Choice, top: number, same: boolean): CompareModel {
  const sa = rankSide(snapshot, a), sb = rankSide(snapshot, b), { a: pa, b: pb, pairs } = pairUp(sa.placed, sb.placed, same);
  const n = Math.min(top, Math.max(pa.length, pb.length)), rows = mixRows(sa.result.benchmarks, sb.result.benchmarks);
  const near = biggestGaps(pairs, 6, 1, n), movers = near.length ? near : biggestGaps(pairs, 6, 1);
  // Each side is read on its own data: today's, with the owner's imported benchmarks when there are some.
  const places = (side: Side, c: Choice) => {
    const s = c.imports?.length ? mergeImports(snapshot, c.imports).snapshot : snapshot;
    return Object.fromEntries(bySide(rows, side).map((r) => { const on = placesOn(s, r.id); return [r.id, Object.fromEntries(movers.flatMap((m) => { const p = on.get(m.modelId); return p ? [[m.modelId, p]] : []; }))]; }));
  };
  const seen = new Set([...pa.slice(0, n), ...pb.slice(0, n)].map((p) => p.modelId)), labs = new Set([...pa.slice(0, n), ...pb.slice(0, n), ...movers].map((p) => p.labId)), weighted = new Set(rows.map((r) => r.id));
  return {
    pa: pa.slice(0, n), pb: pb.slice(0, n), n, overlap: topOverlap(pa, pb, n), gap: biggestGaps(pairs, 1, 3, n)[0], mix: rows, pairs: pairs.filter((p) => seen.has(p.modelId)), movers,
    places: { a: places("a", a), b: places("b", b) }, known: snapshot.benchmarks.filter((x) => weighted.has(x.id)).map((x) => x.id), labs: snapshot.labs.filter((l) => labs.has(l.id)).map(({ id, name, color }) => ({ id, name, color })),
  };
}

/** Two presets that rank alike ("general" ranks as "aa"), so a starter side never mirrors the other. */
const twin = (x: Choice, y: Choice) => {
  const ids = [x, y].map((c) => (c.ref.kind === "preset" ? (c.ref.id === "general" ? "aa" : c.ref.id) : undefined));
  return !!ids[0] && ids[0] === ids[1];
};
export const presetsOf = (snapshot: Snapshot) => PICKER_PRESETS.map((id) => choiceFromPreset(snapshot, id)).filter((c): c is Choice => !!c);
/** The left side that stands in for a ranking the visitor does not have. */
export const starterFor = (presets: Choice[], b: Choice | undefined) => b && presets.find((p) => !twin(p, b));

const starts = new WeakMap<Snapshot, CompareStart>();
export function compareStart(snapshot: Snapshot): CompareStart | undefined {
  const made = starts.get(snapshot);
  if (made) return made;
  const presets = presetsOf(snapshot), b = presets[1], a = starterFor(presets, b);
  if (!a) return undefined;
  const start = { presets, model: compareModel(snapshot, a, b, 10, false), top: 10 };
  starts.set(snapshot, start);
  return start;
}
