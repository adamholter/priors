import type { Snapshot } from "../../src/data/types";

type Data = {
  benchmarks: Pick<
    Snapshot["benchmarks"][number],
    "id" | "sourceId" | "version" | "versionPolicy" | "proxy" | "stoppedPublishing"
  >[];
  observations: Pick<Snapshot["observations"][number], "benchmarkId" | "variantId" | "costUsd" | "durationSec">[];
  sources: Pick<Snapshot["sources"][number], "sourceId" | "status" | "unknownLabels">[];
};

/** Count what reached the published snapshot, including rows retained through a failed read. */
export function coverage(data: Data) {
  const sources = new Map(
    data.sources.map((s) => [s.sourceId, { ok: s.status === "ok", unknown: s.unknownLabels.length }]),
  );
  const boards = new Map(
    data.benchmarks
      .filter((b) => !b.proxy && !b.stoppedPublishing)
      .map((b) => [
        b.id,
        {
          source: b.sourceId,
          version: b.version,
          rows: 0,
          costs: 0,
          durations: 0,
          variants: new Set<string>(),
        },
      ]),
  );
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
  const accountedFor = new Set(data.benchmarks.map((b) => b.id));
  for (const { versionPolicy: v } of data.benchmarks) {
    if (v?.kind === "fresh" && v.supersedes) accountedFor.add(v.supersedes);
  }
  return { sources, boards, accountedFor };
}

type Counts = ReturnType<typeof coverage>;
type Change = {
  source: string;
  benchmark?: string;
  metric: "rows" | "costs" | "durations" | "retained variants" | "unknown labels";
  before: number;
  after: number;
};

export function coverageChanges(previous: Counts, current: Counts): Change[] {
  const changes: Change[] = [];
  // The builder drops the catalog entry when no recognized rows or series remain.
  for (const [benchmark, { source, rows }] of previous.boards) {
    if (rows >= 10 && current.sources.get(source)?.ok && !current.accountedFor.has(benchmark))
      changes.push({ source, benchmark, metric: "rows", before: rows, after: 0 });
  }
  for (const [benchmark, b] of current.boards) {
    const a = previous.boards.get(benchmark),
      source = b.source;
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
    if (retained < before / 2)
      changes.push({ source, benchmark, metric: "retained variants", before, after: retained });
  }
  for (const [source, b] of current.sources) {
    const a = previous.sources.get(source);
    if (a?.ok && b.ok && b.unknown >= a.unknown + 5 && b.unknown >= 2 * a.unknown)
      changes.push({ source, metric: "unknown labels", before: a.unknown, after: b.unknown });
  }
  return changes;
}

/**
 * Names no rule matched that were not there in the earlier snapshot, the ones most boards publish first. Their rows are dropped, so a new
 * model under a new kind of name is missing everywhere until someone adds it (GPT-Ada, Dec 2026: seven boards, a week, and only a macOS
 * notification said so). Efforts in brackets are ignored: "GPT-Ada (max)" is "GPT-Ada".
 */
export function newUnknownNames(
  before: Pick<Snapshot, "sources">,
  after: Pick<Snapshot, "sources">,
): { name: string; boards: string[] }[] {
  // Other people's text, read by an agent each morning: one short line, no control or invisible characters.
  const clean = (l: string) =>
    l
      .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
  const key = (l: string) =>
    clean(l)
      .toLowerCase()
      .replace(/\s*\([^)]*\)/g, "")
      .trim();
  const known = new Set(before.sources.flatMap((s) => s.unknownLabels.map(key))),
    found = new Map<string, { name: string; boards: Set<string> }>();
  for (const s of after.sources)
    for (const l of s.unknownLabels) {
      const k = key(l);
      if (known.has(k)) continue;
      (
        found.get(k) ??
        found
          .set(k, {
            name:
              clean(l)
                .replace(/\s*\([^)]*\)/g, "")
                .trim() || clean(l),
            boards: new Set(),
          })
          .get(k)!
      ).boards.add(s.sourceId);
    }
  return [...found.values()]
    .map((f) => ({ name: f.name, boards: [...f.boards].sort() }))
    .sort((a, b) => b.boards.length - a.boards.length || a.name.localeCompare(b.name));
}
