import type { Snapshot } from "../../src/data/types";

type Data = {
  benchmarks: Pick<Snapshot["benchmarks"][number], "id" | "sourceId" | "version" | "versionPolicy" | "proxy" | "stoppedPublishing">[];
  observations: Pick<Snapshot["observations"][number], "benchmarkId" | "variantId" | "costUsd" | "durationSec">[];
  sources: Pick<Snapshot["sources"][number], "sourceId" | "status" | "unknownLabels">[];
};

/** Count what reached the published snapshot, including rows retained through a failed read. */
export function coverage(data: Data) {
  const sources = new Map(data.sources.map(s => [s.sourceId, { ok: s.status === "ok", unknown: s.unknownLabels.length }]));
  const boards = new Map(data.benchmarks.filter(b => !b.proxy && !b.stoppedPublishing).map(b => [b.id, {
    source: b.sourceId, version: b.version, rows: 0, costs: 0, durations: 0, variants: new Set<string>(),
  }]));
  for (const o of data.observations) {
    const b = boards.get(o.benchmarkId);
    if (!b) continue;
    b.rows++;
    if (o.costUsd != null) b.costs++;
    if (o.durationSec != null) b.durations++;
    // A harness/configuration suffix can change without changing the model or effort.
    b.variants.add(o.variantId.split("~", 1)[0]);
  }
  // Filtered boards and version replacements are intentional absences.
  const accountedFor = new Set(data.benchmarks.map(b => b.id));
  for (const { versionPolicy: v } of data.benchmarks) {
    if (v?.kind === "fresh" && v.supersedes) accountedFor.add(v.supersedes);
  }
  return { sources, boards, accountedFor };
}

type Counts = ReturnType<typeof coverage>;
type Change = { source: string; benchmark?: string; metric: "rows" | "costs" | "durations" | "retained variants" | "unknown labels"; before: number; after: number };

export function coverageChanges(previous: Counts, current: Counts): Change[] {
  const changes: Change[] = [];
  // The builder drops the catalog entry when no recognized rows or series remain.
  for (const [benchmark, { source, rows }] of previous.boards) {
    if (rows >= 10 && current.sources.get(source)?.ok && !current.accountedFor.has(benchmark))
      changes.push({ source, benchmark, metric: "rows", before: rows, after: 0 });
  }
  for (const [benchmark, b] of current.boards) {
    const a = previous.boards.get(benchmark), source = b.source;
    if (!a || a.source !== source || a.version !== b.version || !current.sources.get(source)?.ok) continue;
    // Match the source cache's 40% loss threshold, but only report it. A row drop explains missing fields too.
    const lost = (metric: "rows" | "costs" | "durations") => a[metric] >= 10 && b[metric] < a[metric] * 0.6;
    if (lost("rows")) {
      changes.push({ source, benchmark, metric: "rows", before: a.rows, after: b.rows });
      continue;
    }
    for (const metric of ["costs", "durations"] as const) {
      if (lost(metric)) changes.push({ source, benchmark, metric, before: a[metric], after: b[metric] });
    }
    const before = a.variants.size;
    if (before < 10) continue;
    let retained = 0;
    for (const id of a.variants) if (b.variants.has(id)) retained++;
    if (retained < before / 2) changes.push({ source, benchmark, metric: "retained variants", before, after: retained });
  }
  for (const [source, b] of current.sources) {
    const a = previous.sources.get(source);
    if (a?.ok && b.ok && b.unknown >= a.unknown + 5 && b.unknown >= 2 * a.unknown)
      changes.push({ source, metric: "unknown labels", before: a.unknown, after: b.unknown });
  }
  return changes;
}
