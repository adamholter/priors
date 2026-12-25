import type { Benchmark, Effort, RawRow, Snapshot, Variant } from "@/data/types";
import { normalizeLabel, variantId } from "@/data/normalize";

/* Apart from the import schema, so pages that merge imports do not download the schema library. */
/** Merge imported benchmarks into a snapshot (client- or server-side). Unknown labels are dropped and reported. */
export function mergeImports(snapshot: Snapshot, imports: { benchmark: Omit<Benchmark, "sourceId"> & { sourceId?: string }; rows: Omit<RawRow, "benchmarkId">[] }[]): { snapshot: Snapshot; unknown: string[] } {
  if (!imports.length) return { snapshot, unknown: [] };
  // An import replaces the scraped benchmark with its id, and any earlier import with it. The replaced import's models and efforts still count.
  const last = new Map(imports.map((imp, i) => [imp.benchmark.id, i]));
  const s: Snapshot = { ...snapshot, benchmarks: snapshot.benchmarks.filter((b) => !last.has(b.id)), observations: snapshot.observations.filter((o) => !last.has(o.benchmarkId)), variants: [...snapshot.variants], models: [...snapshot.models] };
  const variants = new Set<string>(), models = new Set(s.models.map((m) => m.id)), maxEffort = new Map<string, Effort>();
  const see = (v: Variant) => {
    variants.add(v.id);
    if (v.effort === "default" || v.effort === "persistent") return;
    const known = maxEffort.get(v.modelId);
    if (!known || ORDER.indexOf(v.effort) > ORDER.indexOf(known)) maxEffort.set(v.modelId, v.effort);
  };
  s.variants.forEach(see);
  const unknown: string[] = [], read = new Map<string, ReturnType<typeof normalizeLabel>>();
  imports.forEach((imp, i) => {
    const kept = last.get(imp.benchmark.id) === i;
    if (kept) s.benchmarks.push({ ...imp.benchmark, sourceId: "import" });
    for (const r of imp.rows) {
      // Imports mostly name the same models, and reading a label is the slow part.
      const key = `${r.modelLabel}\n${r.effort}`, n = read.get(key) ?? normalizeLabel(r.modelLabel, r.effort);
      read.set(key, n);
      if (!n.ok) { unknown.push(r.modelLabel); continue; }
      if (!models.has(n.modelId)) { models.add(n.modelId); s.models.push({ id: n.modelId, name: n.modelName, labId: n.labId, kind: "llm", reasoning: n.reasoningFamily, aliases: [r.modelLabel.toLowerCase()] }); }
      // effort: explicit, else the model's max known effort, else default
      const effort = n.effort ?? maxEffort.get(n.modelId) ?? "default";
      const vid = variantId(n.modelId, effort);
      if (!variants.has(vid)) { const v = { id: vid, modelId: n.modelId, effort }; s.variants.push(v); see(v); }
      if (kept) s.observations.push({ benchmarkId: imp.benchmark.id, variantId: vid, value: r.value, ci: r.ci, costUsd: r.costUsd, outputTokens: r.outputTokens, steps: r.steps, observedAt: snapshot.date, sourceUrl: r.sourceUrl, note: r.note });
    }
  });
  return { snapshot: s, unknown };
}

const ORDER: Effort[] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
