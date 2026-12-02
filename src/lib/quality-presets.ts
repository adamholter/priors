import { categoriesOf } from "@/data/categories";
import type { Benchmark, Snapshot } from "@/data/types";
import type { IndexConfig } from "@/engine";
import { AA_INDEX_SETTINGS } from "@/onboarding/defaults";
import { benchmarkQuality, type BenchmarkQuality } from "@/onboarding/quality";
import { leaderReleases } from "./benchmark-leaders";
import { isOldOrNiche } from "./benchmark-groups";

/**
 * Starting points for a mix, picked and weighted by benchmark quality (`onboarding/quality.ts`, the score the directory and every benchmark
 * page show) and nothing else. A preset takes the best current benchmarks on its subject that at least 70% of today's top models have been run on,
 * one per test, and each benchmark's weight is its quality score.
 */
interface Recipe { id: string; name: string; blurb: string; take: number; perCategory?: number; categories?: string[]; only?: (q: BenchmarkQuality) => boolean }
const RECIPES: Recipe[] = [
  { id: "best", name: "Best overall", blurb: "The highest-quality benchmarks, at most two per topic", take: 12, perCategory: 2 },
  { id: "coding", name: "Coding", blurb: "The highest-quality coding benchmarks", take: 6, categories: ["coding"] },
  { id: "work", name: "Agents & work", blurb: "The highest-quality agent and professional-work benchmarks", take: 8, perCategory: 4, categories: ["agentic", "professional"] },
  { id: "reasoning", name: "Math & reasoning", blurb: "The highest-quality math, science and reasoning benchmarks", take: 8, perCategory: 3, categories: ["math", "science", "reasoning"] },
  { id: "knowledge", name: "Knowledge", blurb: "The highest-quality knowledge and accuracy benchmarks", take: 5, categories: ["knowledge"] },
  { id: "private", name: "Private tests", blurb: "The highest-quality benchmarks whose questions are private, so labs can't train on them", take: 10, perCategory: 2, only: (q) => q.testSet === "private" },
];
/** Not a skill, or a total of other benchmarks: a mix of them would count the same tests twice. */
const NOT_PICKED = new Set(["composite", "cost", "speed", "reliability", "preference", "other"]);
/** Below this a benchmark is not worth a place in a preset, however few its topic has. */
const MIN_QUALITY = 55;
const MIN_PICKS = 3;

/** What a benchmark tests, whoever publishes it and whichever version: "FrontierCode 2.0-AA" and "FrontierCode 2.0" are one test. */
export const testKey = (name: string) => name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\bv?\d+(?:\.\d+)*\b/g, " ").replace(/\b(?:aa|benchmark|fully resolved|reverse evaluation|verified|apex)\b/g, " ").replace(/[^a-z]+/g, "");

export interface QualityPreset { id: string; name: string; blurb: string; weights: Record<string, number> }

const cache = new WeakMap<Snapshot, QualityPreset[]>();
export function qualityPresets(snapshot: Snapshot): QualityPreset[] {
  const hit = cache.get(snapshot);
  if (hit) return hit;
  const quality = new Map(benchmarkQuality(snapshot).map((q) => [q.id, q])), leader = leaderReleases(snapshot);
  const pool = snapshot.benchmarks.flatMap((b): { b: Benchmark; q: BenchmarkQuality }[] => {
    const q = quality.get(b.id);
    if (!q || b.proxy || b.variantOf || b.stoppedPublishing || NOT_PICKED.has(categoriesOf(b)[0]) || q.score < MIN_QUALITY) return [];
    // Seven in ten of today's top models have to be on it, or the ranking it makes is of older ones.
    if (q.frontierMeasured < q.frontierTotal * 0.7 || isOldOrNiche(b, q, leader.get(b.id), snapshot.date)) return [];
    return [{ b, q }];
  }).sort((x, y) => y.q.score - x.q.score || y.q.coverage - x.q.coverage || x.b.name.localeCompare(y.b.name));
  const out = RECIPES.flatMap((r): QualityPreset[] => {
    const weights: Record<string, number> = {}, tests = new Set<string>(), per = new Map<string, number>();
    for (const { b, q } of pool) {
      const cat = categoriesOf(b)[0];
      if ((r.categories && !r.categories.includes(cat)) || (r.only && !r.only(q)) || tests.has(testKey(b.name)) || (per.get(cat) ?? 0) >= (r.perCategory ?? Infinity)) continue;
      tests.add(testKey(b.name)); per.set(cat, (per.get(cat) ?? 0) + 1); weights[b.id] = Math.round(q.score);
      if (Object.keys(weights).length >= r.take) break;
    }
    return Object.keys(weights).length >= MIN_PICKS ? [{ id: r.id, name: r.name, blurb: r.blurb, weights }] : [];
  });
  cache.set(snapshot, out);
  return out;
}

/** The mix a preset makes: no benchmark is required, and a model with half of the weight measured is ranked, its gaps estimated from its peers as on General frontier. */
export const presetMix = (p: Pick<QualityPreset, "name" | "weights">, id: string): IndexConfig => ({ ...AA_INDEX_SETTINGS, id, name: p.name, weights: p.weights, strictness: 50, estimateMissing: true });

/** The preset a mix still is, weight for weight. */
export function presetOf<T extends Pick<QualityPreset, "weights">>(presets: T[], weights: Record<string, number>): T | undefined {
  const on = Object.entries(weights).filter(([, w]) => w > 0);
  return presets.find((p) => on.length === Object.keys(p.weights).length && on.every(([id, w]) => p.weights[id] === w));
}
