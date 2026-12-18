import type { Benchmark, RawRow, Snapshot } from "@/data/types";
import { inferredEffort, normalizeLabel, variantId } from "@/data/normalize";

/* Apart from the import schema, so pages that merge imports do not download the schema library. */
/** Merge imported benchmarks into a snapshot (client- or server-side). Unknown labels are dropped and reported. */
export function mergeImports(snapshot: Snapshot, imports: { benchmark: Omit<Benchmark, "sourceId"> & { sourceId?: string }; rows: Omit<RawRow, "benchmarkId">[] }[]): { snapshot: Snapshot; unknown: string[] } {
  if (!imports.length) return { snapshot, unknown: [] };
  const s: Snapshot = { ...snapshot, benchmarks: [...snapshot.benchmarks], observations: [...snapshot.observations], variants: [...snapshot.variants], models: [...snapshot.models] };
  const variants = new Set(s.variants.map((v) => v.id));
  const models = new Map(s.models.map((m) => [m.id, m]));
  const unknown: string[] = [];
  for (const imp of imports) {
    s.benchmarks = s.benchmarks.filter((b) => b.id !== imp.benchmark.id);
    s.benchmarks.push({ ...imp.benchmark, sourceId: "import" });
    s.observations = s.observations.filter((o) => o.benchmarkId !== imp.benchmark.id);
    const rows = imp.rows.map(r => ({ r, n: normalizeLabel(r.modelLabel, r.effort) }));
    const explicit = new Set(rows.flatMap(({ n }) => n.ok && n.effort ? [variantId(n.modelId, n.effort)] : []));
    for (const { r, n } of rows) {
      if (!n.ok) { unknown.push(r.modelLabel); continue; }
      const m = models.get(n.modelId);
      if (!m) { models.set(n.modelId, { id: n.modelId, name: n.modelName, labId: n.labId, kind: "llm", reasoning: n.reasoningFamily, aliases: [r.modelLabel.toLowerCase()] }); s.models.push(models.get(n.modelId)!); }
      const effort = n.effort ?? (r.effortUnstated ? "default" : inferredEffort(n.modelId,
        new Set(s.variants.filter(v => v.modelId === n.modelId).map(v => v.effort)), id => explicit.has(id)));
      const vid = variantId(n.modelId, effort);
      if (!variants.has(vid)) { variants.add(vid); s.variants.push({ id: vid, modelId: n.modelId, effort }); }
      s.observations.push({ benchmarkId: imp.benchmark.id, variantId: vid, value: r.value, ci: r.ci, costUsd: r.costUsd, outputTokens: r.outputTokens, steps: r.steps, observedAt: snapshot.date, sourceUrl: r.sourceUrl, note: r.note });
    }
  }
  return { snapshot: s, unknown };
}
