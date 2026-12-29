import { categoryName, categoryOrder } from "@/data/categories";
import { formatBenchValue } from "@/lib/benchmark-format";
import { fmtCost, fmtScore, secs } from "@/lib/compare-chooser";
import type { CompareBench, CompareSide, ModelCompareView } from "@/lib/model-view";

/* The pure parts of the two-model page (Versus.tsx): what is compared, who wins it and by how much. */

export type SideKey = "a" | "b";
export type Win = SideKey | null;
type Better = "higher" | "lower";

/** A hex color in OKLab, where distance is how different two colors look. */
function oklab(hex: string): number[] | undefined {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return undefined;
  const [r, g, b] = m.slice(1).map((x) => {
    const c = parseInt(x, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    n = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * n - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * n + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * n - 0.808675766 * s,
  ];
}
/** Two lab colors too close to tell the page's halves apart. Lightness counts for less: the halves are pale tints. */
export function alike(x: string, y: string): boolean {
  if (x.toLowerCase() === y.toLowerCase()) return true;
  const p = oklab(x),
    q = oklab(y);
  return !!p && !!q && Math.hypot((p[0] - q[0]) / 2, p[1] - q[1], p[2] - q[2]) < 0.09;
}

const count = (v: number) =>
  v >= 1e6
    ? `${+(v / 1e6).toFixed(1)}M`
    : v >= 1000
      ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`
      : `${Math.round(v)}`;
export interface Metric {
  id: string;
  label: string;
  better: Better;
  of: (s: CompareSide) => number | undefined;
  fmt: (v: number) => string;
  /** "3.1x cheaper" */ word: string;
}
export const metricsOf = (view: ModelCompareView): Metric[] => [
  { id: "score", label: "Score", better: "higher", of: (s) => s.score, fmt: fmtScore, word: "higher" },
  {
    id: "cost",
    label: view.costBasis === "subscription" ? "Cost per task on plan" : "Cost per task",
    better: "lower",
    of: (s) => s.costUsd,
    fmt: fmtCost,
    word: "cheaper",
  },
  { id: "time", label: "Time per task", better: "lower", of: (s) => s.tpt, fmt: secs, word: "quicker" },
  {
    id: "speed",
    label: "Output speed",
    better: "higher",
    of: (s) => s.speed,
    fmt: (v) => `${Math.round(v)} tok/s`,
    word: "faster",
  },
  { id: "latency", label: "Time to first token", better: "lower", of: (s) => s.latency, fmt: secs, word: "quicker" },
  { id: "tokens", label: "Output tokens per task", better: "lower", of: (s) => s.tokens, fmt: count, word: "fewer" },
];
/** What stands in for a number that does not exist. A score is only missing when the ranking leaves the model out. */
export const absentText = (m: Metric) => (m.id === "score" ? "not ranked" : "not measured");
export const winner = (x: number | undefined, y: number | undefined, better: Better): Win =>
  x == null || y == null || x === y ? null : x > y === (better === "higher") ? "a" : "b";

/** How much better the winner's number is: a multiple, a percentage when the two are close, points for a score. Nothing against zero, which has no multiple. */
export function edgeOf(
  m: Pick<Metric, "id" | "word">,
  x: number | undefined,
  y: number | undefined,
): string | undefined {
  if (x == null || y == null || x === y) return undefined;
  if (m.id === "score") {
    const d = Math.abs(+x.toFixed(1) - +y.toFixed(1));
    return d ? `${d.toFixed(1)} ${m.word}` : undefined;
  }
  const hi = Math.max(x, y),
    lo = Math.min(x, y);
  if (lo <= 0) return undefined;
  const r = hi / lo;
  return r < 1.1
    ? `${Math.max(1, Math.round((r - 1) * 100))}% ${m.word}`
    : `${r >= 10 ? Math.round(r) : r.toFixed(1)}x ${m.word}`;
}

export const benchWin = (x: CompareBench): Win => winner(x.a, x.b, x.higherIsBetter === false ? "lower" : "higher");
export const fmtBench = (b: Pick<CompareBench, "unit">, v: number) =>
  b.unit === "percent"
    ? `${v.toFixed(1)}%`
    : b.unit === "usd"
      ? formatBenchValue(b, v)
      : b.unit === "seconds"
        ? secs(v)
        : Math.abs(v) >= 100
          ? v.toFixed(0)
          : v.toFixed(1);
export const winsOf = (list: CompareBench[]) =>
  list.reduce(
    (n, x) => {
      n[benchWin(x) ?? "tie"]++;
      return n;
    },
    { a: 0, b: 0, tie: 0 },
  );

export interface VersusGroup {
  id: string;
  name: string;
  /** Average share of models beaten on `benches`, 0 to 100, when there are at least two. */ a?: number;
  b?: number;
  benches: CompareBench[];
  wins: { a: number; b: number; tie: number };
}
/** The site's categories in their own order, each with the benchmarks both models took. The two standings and the wins count exactly those, and a benchmark in two categories is in both. */
export function groupsOf(view: Pick<ModelCompareView, "benches">): VersusGroup[] {
  const by = new Map<string, CompareBench[]>();
  for (const x of view.benches) for (const c of x.categories) (by.get(c) ?? by.set(c, []).get(c)!).push(x);
  const mean = (list: CompareBench[], side: "aPlace" | "bPlace") =>
    list.length < 2 ? undefined : (100 * list.reduce((n, x) => n + x[side], 0)) / list.length;
  return [...by]
    .sort(([p], [q]) => categoryOrder(p) - categoryOrder(q))
    .map(([id, benches]) => ({
      id,
      name: categoryName(id),
      a: mean(benches, "aPlace"),
      b: mean(benches, "bPlace"),
      benches,
      wins: winsOf(benches),
    }));
}
