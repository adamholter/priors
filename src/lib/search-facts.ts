import type { BenchmarkUnit, Snapshot } from "@/data/types";
import type { CostBasis } from "@/data/subscription";
import { categoriesOf } from "@/data/categories";
import { defaultConfig } from "@/engine";
import { encodeIndex } from "./url";
import { defaultScoreMix } from "@/onboarding/defaults";
import { modelDirectory } from "./model-directory";
import {
  categoryStanding,
  compareView,
  DOMAIN_MIN_BENCHMARKS,
  NOT_A_DOMAIN,
  olderIds,
  rankingField,
} from "./model-view";

/** One model with every number the search bar can answer with. The score, cost, time and speed are the compare page's, at the model's best effort. */
export interface ModelFact {
  id: string;
  /** Place among current models on the default ranking, as `/models` lists them. Absent: too old, or too little measured. */
  rank?: number;
  score?: number;
  /** Measured cost of one task, USD, on the compare page's pricing. Never a token price. */
  cost?: number;
  /** Seconds per task. */
  time?: number;
  /** Output tokens per second. */
  speed?: number;
  date?: string;
  open?: boolean;
  params?: number;
  /** Average standing in each category, 0 to 100, as "By category" shows it on the model and compare pages. */
  cats?: Record<string, number>;
}
/** One benchmark's best result per model. `r` holds pairs: a model's place in `SearchFacts.models`, then its result. */
export interface BoardFact {
  id: string;
  name: string;
  unit: BenchmarkUnit;
  lower?: true;
  /** Current and about a skill: the compare page counts it in a head to head. */ counts?: true;
  r: number[];
}
export interface SearchFacts {
  date: string;
  costBasis: CostBasis;
  /** The data page's default mix, as a link carries it. */ mix: string;
  models: ModelFact[];
  boards: BoardFact[];
}

// Kept finer than anything shown, so rounding here never moves a number the compare page rounds itself.
const round = (v: number | undefined, digits: number) => (v == null ? undefined : +v.toPrecision(digits));
const cache = new WeakMap<Snapshot, SearchFacts>();

export function searchFacts(snapshot: Snapshot): SearchFacts {
  const hit = cache.get(snapshot);
  if (hit) return hit;
  const mix = defaultConfig(snapshot),
    items = modelDirectory(snapshot).items,
    first = items.find((x) => x.rank === 1)!;
  const { perBench, result } = rankingField(snapshot, mix, mix),
    { options, costBasis } = compareView(snapshot, first.id, undefined, mix, mix);
  const known = new Set(options.map((o) => o.id)),
    listed = items.filter((x) => known.has(x.id));
  const standing = categoryStanding(snapshot, perBench, new Set(result.ranked.map((r) => r.model.id)));
  const models = listed.map((x): ModelFact => {
    const s = compareView(snapshot, x.id, undefined, mix, mix).a,
      cats: Record<string, number> = {};
    for (const [c, table] of standing) {
      const m = table.get(x.id);
      if (m && m.n >= DOMAIN_MIN_BENCHMARKS) cats[c] = Math.round((m.sum / m.n) * 1000) / 10;
    }
    return {
      id: x.id,
      ...(x.rank ? { rank: x.rank } : {}),
      ...(x.score != null ? { score: x.score } : {}),
      ...(s.costUsd != null ? { cost: round(s.costUsd, 6) } : {}),
      ...(s.tpt != null ? { time: Math.round(s.tpt * 10) / 10 } : {}),
      ...(s.speed != null ? { speed: round(s.speed, 6) } : {}),
      ...(x.releaseDate ? { date: x.releaseDate } : {}),
      ...(x.openWeights != null ? { open: x.openWeights } : {}),
      ...(x.paramsB ? { params: x.paramsB } : {}),
      ...(Object.keys(cats).length ? { cats } : {}),
    };
  });
  const at = new Map(models.map((m, i) => [m.id, i])),
    older = olderIds(snapshot);
  const boards = snapshot.benchmarks.flatMap((b): BoardFact[] => {
    if (b.proxy) return [];
    const r: number[] = [],
      seen = new Set<string>();
    for (const row of perBench.get(b.id) ?? []) {
      if (seen.has(row.modelId)) continue;
      seen.add(row.modelId);
      const i = at.get(row.modelId);
      if (i != null) r.push(i, round(row.value, 6)!);
    }
    if (!r.length) return [];
    // The compare page's own rule for a benchmark that counts in a head to head, the three measured models included.
    const counts =
      !b.variantOf &&
      !b.stoppedPublishing &&
      !older.has(b.id) &&
      seen.size >= 3 &&
      categoriesOf(b).some((c) => !NOT_A_DOMAIN.has(c));
    return [
      {
        id: b.id,
        name: b.shortName ?? b.name,
        unit: b.unit,
        ...(b.higherIsBetter ? {} : { lower: true as const }),
        ...(counts ? { counts: true as const } : {}),
        r,
      },
    ];
  });
  const out: SearchFacts = {
    date: snapshot.date,
    costBasis,
    mix: encodeIndex(defaultScoreMix(snapshot)),
    models,
    boards,
  };
  cache.set(snapshot, out);
  return out;
}
