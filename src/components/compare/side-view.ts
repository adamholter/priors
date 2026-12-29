import { columnsOf, observationsOf } from "../../data/columns";
import type { Snapshot } from "../../data/types";
import { biggestGaps, mixRows, pairUp, type Pair, type Placed } from "../../lib/compare";
import { mergeImports } from "../../lib/import-merge";
import { rankSide, type Choice } from "./choice";

/** How long the top lists can be. */
export const TOPS = [5, 10, 20] as const;

/** Every model's place on one benchmark. */
interface Places {
  of: number;
  rank: Record<string, number>;
}
/** One side as the page draws it: its models in order, each benchmark's share, and the places on those benchmarks. */
export interface SideView {
  placed: Placed[];
  benchmarks: Parameters<typeof mixRows>[0];
  places: Record<string, Places>;
}
export interface LabMark {
  id: string;
  name: string;
  color?: string;
}

/** Every model's place on one benchmark by its best result at any effort. Equal results share a place. */
function placesOn(snapshot: Snapshot, benchmarkId: string): Places {
  const low = snapshot.benchmarks.find((b) => b.id === benchmarkId)?.higherIsBetter === false,
    modelOf = columnsOf(snapshot).modelOf,
    best = new Map<string, number>();
  for (const o of observationsOf(snapshot, benchmarkId)) {
    const id = modelOf.get(o.variantId) ?? o.variantId.split("@")[0],
      had = best.get(id);
    if (had === undefined || (low ? o.value < had : o.value > had)) best.set(id, o.value);
  }
  const sorted = [...best].sort((x, y) => (low ? x[1] - y[1] : y[1] - x[1])),
    out: Places = { of: sorted.length, rank: {} };
  let rank = 0;
  sorted.forEach(([id, v], i) => {
    if (!i || v !== sorted[i - 1][1]) rank = i + 1;
    out.rank[id] = rank;
  });
  return out;
}

/** A side read on its own data: today's, with the owner's imported benchmarks when there are some. */
export function sideView(snapshot: Snapshot, choice: Choice, rank = rankSide): SideView {
  const { result, placed } = rank(snapshot, choice),
    data = choice.imports?.length ? mergeImports(snapshot, choice.imports).snapshot : snapshot;
  const benchmarks = result.benchmarks.map(({ benchmark: { id, name, shortName }, share }) => ({
    benchmark: { id, name, shortName },
    share,
  }));
  return {
    placed,
    benchmarks,
    places: Object.fromEntries(
      benchmarks.filter((x) => x.share > 0).map((x) => [x.benchmark.id, placesOn(data, x.benchmark.id)]),
    ),
  };
}

/** The models two top lists split on most. */
export function moversOf(pa: Placed[], pb: Placed[], top: number): Pair[] {
  const { pairs } = pairUp(pa, pb),
    near = biggestGaps(pairs, 6, 1, top);
  return near.length ? near : biggestGaps(pairs, 6, 1);
}

/** The left starter for a visitor with no ranking: the first preset that ranks unlike the right side ("general" ranks as "aa"). */
export function starterFor(presets: Choice[], b: Choice): Choice | undefined {
  const rankId = (c: Choice) => (c.ref.kind === "preset" ? (c.ref.id === "general" ? "aa" : c.ref.id) : undefined);
  return presets.find((p) => !rankId(p) || rankId(p) !== rankId(b));
}

/** The comparison the page opens on, worked out by the server so it draws before the browser has the dataset. */
export interface FirstBoard {
  a: SideView;
  b: SideView;
  presets: Choice[];
  labs: LabMark[];
  /** The benchmarks with a page of their own. */ known: string[];
}

/** Holds what the page can show for these two sides without the dataset: any top length, same models or not, either way round. */
export function firstBoard(snapshot: Snapshot, a: Choice, b: Choice, presets: Choice[], rank = rankSide): FirstBoard {
  const va = sideView(snapshot, a, rank),
    vb = sideView(snapshot, b, rank),
    shown = new Set<string>();
  for (const same of [false, true]) {
    const p = pairUp(va.placed, vb.placed, same);
    for (const top of TOPS)
      for (const [x, y] of [
        [p.a, p.b],
        [p.b, p.a],
      ])
        for (const m of moversOf(x, y, Math.min(top, Math.max(x.length, y.length)))) shown.add(m.modelId);
  }
  const trim = (v: SideView): SideView => ({
    ...v,
    places: Object.fromEntries(
      Object.entries(v.places).map(([id, p]) => [
        id,
        { of: p.of, rank: Object.fromEntries([...shown].filter((m) => m in p.rank).map((m) => [m, p.rank[m]])) },
      ]),
    ),
  });
  const labs = new Set([...va.placed, ...vb.placed].map((p) => p.labId)),
    used = new Set([...va.benchmarks, ...vb.benchmarks].map((x) => x.benchmark.id));
  return {
    a: trim(va),
    b: trim(vb),
    presets,
    labs: snapshot.labs.filter((l) => labs.has(l.id)).map(({ id, name, color }) => ({ id, name, color })),
    known: snapshot.benchmarks.filter((x) => used.has(x.id)).map((x) => x.id),
  };
}
