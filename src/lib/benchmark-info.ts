import { categoryNames } from "@/data/categories";
import type { Benchmark, Snapshot } from "@/data/types";

/** One model's best result. `width` is its bar, in percent of the scale. `lab` is absent when the snapshot does not name one. */
type InfoRow = {
  id: string;
  name: string;
  lab?: { id: string; color: string };
  value: number;
  effort: string;
  width: number;
};
/** Everything the "About this benchmark" popup draws, under 1 KB compressed: `BenchmarkInfo` works it out from a loaded dataset, and `/api/benchmarks/[id]` sends it to a page that has none. */
export type BenchmarkInfoData = Pick<
  Benchmark,
  "id" | "name" | "description" | "url" | "unit" | "higherIsBetter" | "effortBasis" | "lastUpdated"
> & { categories: string; total: number; top: InfoRow[] };

/** A benchmark's best configuration per model, as published, best first. Null for an id the snapshot does not have. */
export function benchmarkInfo(snapshot: Snapshot, id: string): BenchmarkInfoData | null {
  const b = snapshot.benchmarks.find((x) => x.id === id);
  if (!b) return null;
  const variants = new Map(snapshot.variants.map((v) => [v.id, v])),
    models = new Map(snapshot.models.map((m) => [m.id, m])),
    labs = new Map(snapshot.labs.map((l) => [l.id, l]));
  const best = new Map<string, { value: number; effort: string }>();
  for (const o of snapshot.observations) {
    if (o.benchmarkId !== id) continue;
    const v = variants.get(o.variantId),
      mid = v?.modelId ?? o.variantId.split("@")[0],
      cur = best.get(mid);
    if (!cur || (b.higherIsBetter ? o.value > cur.value : o.value < cur.value))
      best.set(mid, { value: o.value, effort: v?.effort ?? "default" });
  }
  const rows = [...best].sort(([, p], [, q]) => (b.higherIsBetter ? q.value - p.value : p.value - q.value)),
    values = rows.map(([, x]) => x.value);
  const lo = b.unit === "percent" ? 0 : Math.min(...values),
    hi = b.unit === "percent" ? 100 : Math.max(...values);
  const width = (v: number) => Math.max(3, hi > lo ? ((b.higherIsBetter ? v - lo : hi - v) / (hi - lo)) * 100 : 50);
  return {
    id,
    name: b.name,
    description: b.description,
    url: b.url,
    unit: b.unit,
    higherIsBetter: b.higherIsBetter,
    effortBasis: b.effortBasis,
    lastUpdated: b.lastUpdated,
    categories: categoryNames(b),
    total: rows.length,
    top: rows.slice(0, 10).map(([mid, x]) => {
      const m = models.get(mid),
        lab = labs.get(m?.labId ?? "");
      return {
        id: mid,
        name: m?.name ?? mid,
        lab: lab && { id: lab.id, color: lab.color },
        ...x,
        width: width(x.value),
      };
    }),
  };
}
