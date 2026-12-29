import type { Snapshot } from "@/data/types";

export interface BenchmarkLeader {
  name: string;
  labId: string;
  value: number;
  released?: string;
}

const cache = new WeakMap<Snapshot, { leaders: Map<string, BenchmarkLeader>; counts: Map<string, number> }>();
/** One observation pass for the leader dots and the picker counts. Retain only the totals. */
export function benchmarkStats(snapshot: Snapshot) {
  const hit = cache.get(snapshot);
  if (hit) return hit;
  const benches = new Map(snapshot.benchmarks.map((b) => [b.id, b])),
    model = new Map(snapshot.variants.map((v) => [v.id, v.modelId])),
    names = new Map(snapshot.models.map((m) => [m.id, m]));
  const best = new Map<string, { modelId: string; value: number }>();
  const measured = new Map<string, Set<string>>();
  const prefixes = new Map(snapshot.variants.map((v) => [v.id, v.id.split("@")[0]]));
  for (const o of snapshot.observations) {
    // As in the picker, count a model once across all its efforts and harnesses.
    let ids = measured.get(o.benchmarkId);
    if (!ids) measured.set(o.benchmarkId, (ids = new Set()));
    ids.add(prefixes.get(o.variantId) ?? o.variantId.split("@")[0]);
    const b = benches.get(o.benchmarkId);
    if (!b || !Number.isFinite(o.value)) continue;
    const modelId = model.get(o.variantId) ?? model.get(o.variantId.split("~")[0]) ?? o.variantId.split("@")[0],
      cur = best.get(o.benchmarkId);
    if (!cur || (b.higherIsBetter === false ? o.value < cur.value : o.value > cur.value))
      best.set(o.benchmarkId, { modelId, value: o.value });
  }
  const leaders = new Map<string, BenchmarkLeader>();
  for (const [id, l] of best) {
    const m = names.get(l.modelId);
    if (m) leaders.set(id, { name: m.name, labId: m.labId, value: l.value, released: m.releaseDate });
  }
  const out = { leaders, counts: new Map([...measured].map(([id, models]) => [id, models.size])) };
  cache.set(snapshot, out);
  return out;
}
export const leaderReleases = (snapshot: Snapshot) =>
  new Map([...benchmarkStats(snapshot).leaders].map(([id, l]) => [id, l.released]));
