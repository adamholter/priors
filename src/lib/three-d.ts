/** One ranking read on three measures, for `/3d`: which models are plotted, their scales, and who beats whom. Pure; tested. */
import type { RankedVariant } from "@/engine";
import { chartLabel, money, type FormulaInputs } from "./metrics";

/** What each plottable measure means: which end is better, whether a log axis suits it, and how its values read. */
export interface AxisMeta {
  better: "higher" | "lower";
  log: boolean;
  format: (v: number) => string;
}

const secs = (v: number) =>
  v >= 3600
    ? `${(v / 3600).toFixed(1)} h`
    : v >= 120
      ? `${Math.round(v / 60)} min`
      : v >= 10
        ? `${Math.round(v)} s`
        : `${v.toFixed(1)} s`;
const compact = (v: number) =>
  v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1000 ? `${(v / 1000).toFixed(v >= 1e4 ? 0 : 1)}k` : `${Math.round(v)}`;

export const AXIS_META: Record<string, AxisMeta> = {
  score: { better: "higher", log: false, format: (v) => v.toFixed(1) },
  cost: { better: "lower", log: true, format: money },
  time: { better: "lower", log: true, format: secs },
  speed: { better: "higher", log: true, format: (v) => `${compact(v)} tok/s` },
  latency: { better: "lower", log: true, format: secs },
  tokens: { better: "lower", log: true, format: (v) => `${compact(v)} tok` },
  uptime: { better: "higher", log: false, format: (v) => `${v.toFixed(v >= 99 ? 2 : 1)}%` },
  usage: { better: "higher", log: true, format: (v) => `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}%` },
  age: { better: "lower", log: false, format: (v) => `${Math.round(v)} d` },
};
export const metaFor = (name: string): AxisMeta =>
  AXIS_META[name] ?? { better: "higher", log: false, format: (v) => v.toPrecision(3) };

export interface Axis {
  name: string;
  min: number;
  max: number;
  meta: AxisMeta;
}
const axisIsLog = (axis: Axis) => axis.meta.log && axis.min > 0;

/** Rows with a value on all three measures, one per model (its best-scoring row) unless `all`. */
export function plotRows(ranked: RankedVariant[], inputs: FormulaInputs, axes: [string, string, string], all = false) {
  const { of } = inputs.get();
  const rows: { r: RankedVariant; raw: [number, number, number] }[] = [];
  for (const r of ranked) {
    const v = of(r);
    const raw = axes.map((a) => v[a]) as (number | undefined)[];
    if (raw.every((x): x is number => x != null && Number.isFinite(x) && x >= 0))
      rows.push({ r, raw: raw as [number, number, number] });
  }
  return all
    ? rows
    : [
        ...rows
          .reduce((m, x) => {
            const b = m.get(x.r.model.id);
            if (!b || x.r.score > b.r.score) m.set(x.r.model.id, x);
            return m;
          }, new Map<string, (typeof rows)[number]>())
          .values(),
      ];
}

/** Where a raw value sits on an axis: 0 at the worse end, 1 at the better end. */
function unitOf(axis: Axis, v: number, log: boolean): number {
  const lo = axis.meta.better === "higher" ? axis.min : axis.max,
    hi = axis.meta.better === "higher" ? axis.max : axis.min;
  if (log && axis.min > 0) {
    const a = Math.log10(lo),
      b = Math.log10(hi);
    return a === b ? 0.5 : (Math.log10(v) - a) / (b - a);
  }
  return lo === hi ? 0.5 : (v - lo) / (hi - lo);
}

/** Round values to mark on an axis, inside its range: 1, 2 and 5 steps on a log axis, a round step on a linear one. About `count` of them. */
export function axisTicks(axis: Axis, count = 5): { value: number; u: number; label: string }[] {
  const log = axisIsLog(axis),
    values: number[] = [];
  if (axis.max > axis.min) {
    const decades = log ? Math.log10(axis.max / axis.min) : 0,
      seconds = axis.name === "time" || axis.name === "latency";
    if (log && decades >= 1.2) {
      const steps = decades > count * 0.8 ? [1] : decades > count * 0.4 ? [1, 3] : [1, 2, 5];
      for (let e = Math.floor(Math.log10(axis.min)); e <= Math.ceil(Math.log10(axis.max)); e++)
        for (const s of steps) {
          const v = s * 10 ** e;
          if (v >= axis.min && v <= axis.max) values.push(+v.toPrecision(3));
        }
    } else {
      // A narrow log axis gets plain steps too: 1-2-5 would leave one or two marks. Durations step in whole minutes once they reach them.
      const rough = (axis.max - axis.min) / count,
        power = 10 ** Math.floor(Math.log10(rough)),
        minutes = [60, 120, 300, 600, 900, 1800, 3600, 7200].find((s) => s >= rough);
      const step =
        seconds && rough >= 30 && minutes ? minutes : [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
      // Counted in whole steps, with a limit: adding a tiny step to a large value may never move it.
      const first = Math.ceil(axis.min / step),
        last = Math.floor((axis.max + step * 1e-9) / step);
      if (
        step > 0 &&
        axis.max - axis.min > Math.abs(axis.max) * 1e-12 &&
        first + 1 > first &&
        last - first <= count * 4
      )
        for (let i = first; i <= last; i++) values.push(+(i * step).toPrecision(10));
    }
  }
  return values.map((value) => ({ value, u: unitOf(axis, value, log), label: axis.meta.format(value) }));
}

/**
 * Coordinates the page shares: `good[i]` is 0 at the worse end of axis i and 1 at the better end, so (1, 1, 1) is best. There is a
 * margin past the worst value so differences are visible, and time per task is on a linear axis (the wait as felt).
 */
export type Tri<T> = [T, T, T];
export const ACROSS = 0,
  UP = 1,
  DEPTH = 2;
export type AxisIndex = 0 | 1 | 2;
/** Reading order for a model's numbers: the score first, then what it costs. */
export const READ: AxisIndex[] = [UP, ACROSS, DEPTH];

export interface Measure {
  name: string;
  label: string;
  short: string;
  better: "higher" | "lower";
  log: boolean;
  format: (v: number) => string;
}

const SHORT: Record<string, string> = {
  score: "Score",
  cost: "Cost",
  time: "Time",
  speed: "Speed",
  latency: "Latency",
  tokens: "Tokens",
  uptime: "Uptime",
  usage: "Usage",
  age: "Age",
};
export const plain = (label = "") => label.replace(/\s*\([^()]*\)\s*$/, "");

export function measureOf(name: string, label: string): Measure {
  const meta = metaFor(name);
  return {
    name,
    label: plain(label),
    short: SHORT[name] ?? plain(label),
    better: meta.better,
    log: meta.log && name !== "time",
    format: meta.format,
  };
}

export interface Tick {
  value: number;
  good: number;
  label: string;
}
export interface Scale {
  m: Measure;
  log: boolean;
  good: (v: number) => number;
  value: (g: number) => number;
  ticks: (count?: number) => Tick[];
}

export function makeScale(m: Measure, values: number[], padWorst: number, padBest: number): Scale {
  const log = m.log && values.every((v) => v > 0);
  const t = log ? Math.log10 : (v: number) => v,
    inv = log ? (x: number) => 10 ** x : (x: number) => x;
  let lo = Math.min(...values.map(t)),
    hi = Math.max(...values.map(t));
  if (!(hi - lo > 1e-9)) {
    lo -= 0.5;
    hi += 0.5;
  }
  const worst = m.better === "higher" ? lo : hi,
    best = m.better === "higher" ? hi : lo,
    span = best - worst;
  let w = worst - span * padWorst,
    b = best + span * padBest;
  // A plain axis never runs below zero.
  if (!log && lo >= 0) {
    w = Math.max(0, w);
    b = Math.max(0, b);
  }
  const good = (v: number) => (t(v) - w) / (b - w),
    value = (g: number) => inv(w + g * (b - w));
  return {
    m,
    log,
    good,
    value,
    ticks: (count = 5) => {
      const a = value(0),
        c = value(1);
      return axisTicks(
        { name: m.name, min: Math.min(a, c), max: Math.max(a, c), meta: { better: m.better, log, format: m.format } },
        count,
      ).map((k) => ({ value: k.value, good: good(k.value), label: m.name === "score" ? String(k.value) : k.label }));
    },
  };
}

export interface Datum {
  id: string;
  modelId: string;
  name: string;
  labId: string;
  labName: string;
  /** The lab's mark color under the current palette. */
  color: string;
  r: RankedVariant;
  raw: Tri<number>;
  good: Tri<number>;
  /** Nothing is at least as good on all three and better on one. */
  frontier: boolean;
  /** Better than the median model on all three. */
  inZone: boolean;
  /** Distance from the best corner; smaller is better. */
  gap: number;
}

export interface Field {
  points: Datum[];
  byId: Map<string, Datum>;
  measures: Tri<Measure>;
  scales: Tri<Scale>;
  /** The median model on each axis, as goodness: above all three is "good on all three". */
  median: Tri<number>;
}

const mid = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0.5;
};
/** Room kept past the worst and best values, per axis: more below the up axis so the lowest model still has height. */
const PADS: Tri<[number, number]> = [
  [0.07, 0.09],
  [0.16, 0.05],
  [0.07, 0.09],
];

export function buildField(
  ranked: RankedVariant[],
  inputs: FormulaInputs,
  measures: Tri<Measure>,
  allEfforts: boolean,
  colorOf: (labId: string) => string,
  labName: (labId: string) => string,
): Field {
  const placed = plotRows(ranked, inputs, measures.map((m) => m.name) as Tri<string>, allEfforts);
  const scales = measures.map((m, i) =>
    makeScale(
      m,
      placed.map((p) => p.raw[i]),
      PADS[i][0],
      PADS[i][1],
    ),
  ) as Tri<Scale>;
  const points: Datum[] = placed.map((p) => {
    const good = p.raw.map((v, i) => scales[i].good(v)) as Tri<number>;
    return {
      id: p.r.variant.id,
      modelId: p.r.model.id,
      name: chartLabel(p.r),
      labId: p.r.model.labId,
      labName: labName(p.r.model.labId),
      color: colorOf(p.r.model.labId),
      r: p.r,
      raw: p.raw,
      good,
      frontier: false,
      inZone: false,
      gap: Math.hypot(1 - good[0], 1 - good[1], 1 - good[2]),
    };
  });
  const median = [0, 1, 2].map((i) => mid(points.map((p) => p.good[i]))) as Tri<number>;
  for (const p of points) {
    p.inZone = p.good.every((g, i) => g >= median[i] - 1e-9);
    p.frontier = !points.some((q) => dominates(q, p));
  }
  return { points, byId: new Map(points.map((p) => [p.id, p])), measures, scales, median };
}

/** A value for a narrow column whose heading already names the measure: units that only repeat it are left off. */
export const brief = (m: Measure, v: number) => m.format(v).replace(/ tok(\/s)?$/, "");

export const dominates = (a: Datum, b: Datum) =>
  a !== b && a.good.every((g, i) => g >= b.good[i]) && a.good.some((g, i) => g > b.good[i]);
/** The nearest-to-best model that is at least as good on all three, if any. */
export const dominatorOf = (field: Field, p: Datum) =>
  field.points.filter((q) => dominates(q, p)).sort((a, b) => a.gap - b.gap)[0];
/** 1 = best of all on this axis. */
export const rankOn = (field: Field, p: Datum, i: AxisIndex) =>
  1 + field.points.filter((q) => q.good[i] > p.good[i]).length;
export const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
export const byUp = (a: Datum, b: Datum) => b.good[UP] - a.good[UP] || a.gap - b.gap;
/** The highest model whose floor measures are both within the budget (`a`, `c`: 0 at the better end). */
export const bestWithin = (field: Field, a: number, c: number) =>
  field.points.filter((p) => 1 - p.good[ACROSS] <= a + 1e-5 && 1 - p.good[DEPTH] <= c + 1e-5).sort(byUp)[0] as
    Datum | undefined;

/** The order names are placed in: what is picked, then good on all three, then the frontier from the highest up. */
export function labelOrder(points: Datum[], hot: (string | null)[]): Datum[] {
  const rank = (p: Datum) => (hot.includes(p.id) ? 0 : p.inZone && p.frontier ? 1 : p.frontier ? 2 : p.inZone ? 3 : 4);
  return [...points].sort((a, b) => rank(a) - rank(b) || byUp(a, b));
}
