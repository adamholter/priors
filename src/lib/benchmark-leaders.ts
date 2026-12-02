import type { Snapshot } from "@/data/types";

export interface BenchmarkLeader { name: string; labId: string; value: number; released?: string }

const cache = new WeakMap<Snapshot, Map<string, BenchmarkLeader>>();
/** The model on top of each benchmark right now. */
export function benchmarkLeaders(snapshot: Snapshot): Map<string, BenchmarkLeader> {
  const hit = cache.get(snapshot);
  if (hit) return hit;
  const benches = new Map(snapshot.benchmarks.map((b) => [b.id, b])), model = new Map(snapshot.variants.map((v) => [v.id, v.modelId])), names = new Map(snapshot.models.map((m) => [m.id, m]));
  const best = new Map<string, { modelId: string; value: number }>();
  for (const o of snapshot.observations) {
    const b = benches.get(o.benchmarkId);
    if (!b || !Number.isFinite(o.value)) continue;
    const modelId = model.get(o.variantId) ?? model.get(o.variantId.split("~")[0]) ?? o.variantId.split("@")[0], cur = best.get(o.benchmarkId);
    if (!cur || (b.higherIsBetter === false ? o.value < cur.value : o.value > cur.value)) best.set(o.benchmarkId, { modelId, value: o.value });
  }
  const out = new Map<string, BenchmarkLeader>();
  for (const [id, l] of best) { const m = names.get(l.modelId); if (m) out.set(id, { name: m.name, labId: m.labId, value: l.value, released: m.releaseDate }); }
  cache.set(snapshot, out);
  return out;
}
export const leaderReleases = (snapshot: Snapshot) => new Map([...benchmarkLeaders(snapshot)].map(([id, l]) => [id, l.released]));
