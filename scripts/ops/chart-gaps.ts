import type { Snapshot } from "../../src/data/types";
import { latestAAIndex } from "../../src/data/aa-index";
import { taskMetricData } from "../../src/data/task-metrics";
import { computeIndex } from "../../src/engine";
import { addBenchmarks } from "../../src/lib/ask-commands";
import { leaders } from "../../src/lib/leaders";
import { aaIndexMix } from "../../src/onboarding/defaults";

const bare = (variantId: string) => variantId.split("~", 1)[0];

/**
 * What a visitor would find missing, whatever lost it (a scraper, the build, the engine or a mix's settings). `coverage.ts` compares row
 * counts per board; this ranks the data the way the site does and looks for the models. Three things have to hold:
 * 1. Every model and effort on Artificial Analysis' newest index is ranked by the opening ranking, with a cost where Artificial Analysis measured one.
 * 2. None that the last snapshot had there is gone, and a leading model survives a new version of the index.
 * 3. Ranking by every Artificial Analysis benchmark still ranks today's leading models.
 * Empty when they do, else one line per gap. The scrape job checks each snapshot it publishes and `npm run scrape:health` repeats it.
 */
export function chartGaps(snapshot: Snapshot, previous?: Snapshot | null): string[] {
  const index = latestAAIndex(snapshot);
  if (!index) return ["Artificial Analysis' index is not in the data"];
  const out: string[] = [],
    rowsOf = (s: Snapshot, id: string) => s.observations.filter((o) => o.benchmarkId === id),
    rows = rowsOf(snapshot, index.id);
  // Every release date: leaving out models older than six months is a setting the visitor sees, not a gap.
  const scored = new Set(rows.map((o) => bare(o.variantId))),
    mix = { ...aaIndexMix(snapshot), variants: "all" as const, costBasis: "api" as const, releasedAfter: "" };
  const ranked = new Map(computeIndex(snapshot, mix).ranked.map((r) => [bare(r.variant.id), r]));
  const costs = taskMetricData(snapshot, "aa", "cost");
  const missing = [...scored].filter((id) => !ranked.has(id)),
    unpriced = [...scored].filter((id) => ranked.has(id) && costs.get(id) && ranked.get(id)!.costUsd == null);
  if (missing.length) out.push(`scored by ${index.name} but not ranked: ${missing.join(", ")}`);
  if (unpriced.length) out.push(`has a cost at Artificial Analysis but none on the chart: ${unpriced.join(", ")}`);

  const before = previous ? latestAAIndex(previous) : undefined;
  if (previous && before) {
    // By Artificial Analysis' own id for the row, so a model Priors files under a better name or effort is not "gone".
    const key = (o: Snapshot["observations"][number]) => o.sourceModelId ?? bare(o.variantId),
      now = new Set(rows.map(key));
    const gone =
      before.id === index.id
        ? rowsOf(previous, before.id)
            .filter((o) => !now.has(key(o)))
            .map((o) => bare(o.variantId))
        : [];
    if (gone.length) out.push(`on ${index.name} in the ${previous.date} data and gone now: ${gone.join(", ")}`);
    const models = new Set([...scored].map((id) => id.split("@", 1)[0])),
      lost = before.id === index.id ? [] : leaders(previous).filter((id) => !models.has(id));
    if (lost.length) out.push(`leading on ${before.name} and not on ${index.name}: ${lost.join(", ")}`);
  }

  const all = snapshot.benchmarks
    .filter((b) => b.id.startsWith("aa-") && !b.proxy && b.category !== "speed" && b.category !== "cost")
    .map((b) => b.id);
  const every = computeIndex(snapshot, {
      ...addBenchmarks(all, true)({ snapshot, pool: [], autoHidden: [] })(aaIndexMix(snapshot)),
      variants: "all",
    }),
    there = new Set(every.ranked.map((r) => r.model.id));
  const left = leaders(snapshot).filter((id) => !there.has(id));
  if (left.length) out.push(`left out of a ranking by every Artificial Analysis benchmark: ${left.join(", ")}`);
  return out;
}
