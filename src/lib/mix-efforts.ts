import { publishedSI } from "@/data/singularity";
import type { Benchmark } from "@/data/types";
import type { IndexConfig, IndexResult } from "@/engine";
import { isAAWeights } from "./default-index";

const published = (c: IndexConfig) => isAAWeights(c) || publishedSI(c);

/**
 * A published index is ranked on exact efforts only, since its publisher scored each one. A mix made from it is not that index any more,
 * and few boards run every effort, so exact matching would leave most models one effort. It goes back to the usual matching.
 */
export function mixEfforts(was: IndexConfig, next: IndexConfig): IndexConfig {
  return was.effortMatching === "strict" && next.effortMatching === "strict" && published(was) && !published(next)
    ? { ...next, effortMatching: "calibrated" }
    : next;
}

/** Set once this browser's saved copies of the featured mixes have been put right, so exact efforts chosen after that stay chosen. */
export const FEATURED_EFFORTS_KEY = "priors:featured-efforts";
const FEATURED = new Set(["Coding", "Knowledge work", "Science & reasoning"]);
/** Until 2026-12-29 the featured mixes asked for exact efforts, and saved copies kept that. Their name and settings together tell them apart. */
export const healFeatured = (list: IndexConfig[]): IndexConfig[] =>
  list.map((i) =>
    FEATURED.has(i.name) && i.strictness === 70 && i.effortMatching === "strict" && !i.estimateMissing
      ? { ...i, effortMatching: "calibrated" }
      : i,
  );

/** The index behind a chart in words, for the chart agent: what is in it, how it treats efforts, and which efforts it leaves out and why. */
export function indexNotes(
  { config, benchmarks, ranked, excluded }: Pick<IndexResult, "config" | "benchmarks" | "ranked" | "excluded">,
  all: Pick<Benchmark, "id" | "name">[],
): string {
  const name = (id: string) => all.find((b) => b.id === id)?.name ?? id,
    on = new Set(ranked.map((r) => r.model.id));
  // Models that rank at some effort come first: a missing sibling effort is what people ask about.
  const out = [...excluded]
    .sort((a, b) => +on.has(b.model.id) - +on.has(a.model.id) || b.measuredShare - a.measuredShare)
    .slice(0, 60);
  return [
    `Index behind the scores: "${config.name}" = ${benchmarks.map((b) => `${b.benchmark.name} ${Math.round(b.share)}%`).join(", ")}. Strictness ${config.strictness ?? 50}. Missing efforts: ${config.effortMatching === "strict" || config.strictness === 100 ? "exact efforts only, never estimated" : "estimated from the model's other efforts"}.`,
    out.length
      ? `Efforts this index leaves out, so no chart of it can show them (share of the mix measured; what is missing): ${out.map((e) => `${e.variant.id}: ${e.reason === "required" ? "a required benchmark is missing" : `${Math.round(e.measuredShare * 100)}%`}; ${e.missing.slice(0, 4).map(name).join(", ")}${e.missing.length > 4 ? ` and ${e.missing.length - 4} more` : ""}`).join(" | ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
