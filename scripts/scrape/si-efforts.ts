/**
 * Singularity Index scores at each reasoning effort.
 *
 * SI publishes one score per model, fitted on the model's best result at any effort on each benchmark. The benchmarks that
 * ran several efforts also say how far each effort falls short, so a lower effort is estimated with SI's own curves: take the
 * benchmarks that ran both it and the model's top effort, fit them once with that effort's results and once with the model's
 * best results, and take the gap off the published score. Comparing the same benchmarks twice cancels out which ones ran.
 *
 * Fitting both sides by SI's rule means no effort can land above the published score. SI needs five results to rank a model,
 * and an effort here needs five shared benchmarks. The range adds the uncertainty of the gap to the published 90% interval,
 * so it is never narrower than SI's.
 */
import { SCORE_ESTIMATED } from "../../src/data/columns";
import { SI_ID } from "../../src/data/singularity";
import { EFFORT_ORDER, type Effort, type Observation, type ScoreCurve, type Snapshot } from "../../src/data/types";

export const MIN_SHARED = 5;
const DRAWS = 1000,
  TOP = 300;

type Estimate = NonNullable<Snapshot["estimates"]>[number];
/** One result, 0 to 1 with higher better, on the benchmark's curve. */
export interface CurvePoint {
  curve: ScoreCurve;
  score: number;
}

const loss = ({ curve, score }: CurvePoint, c: number) =>
  curve.weight * (score - 1 / (1 + Math.exp(-curve.slope * (c - curve.difficulty)))) ** 2;

/** SI's fit: the capability whose expected scores are closest to the results, by weighted least squares, to 0.01. */
export function fitCapability(points: CurvePoint[]): number {
  const total = (c: number) => points.reduce((sum, p) => sum + loss(p, c), 0);
  let best = 0,
    low = Infinity;
  const search = (from: number, to: number, step: number) => {
    for (let i = 0; from + i * step <= to + 1e-9; i++) {
      const c = from + i * step,
        x = total(c);
      if (x < low) {
        low = x;
        best = c;
      }
    }
  };
  search(0, TOP, 1);
  for (const step of [0.1, 0.01]) search(best - 12 * step, best + 12 * step, step);
  return Math.round(best * 100) / 100;
}

/** 90% range of the gap between two fits on the same benchmarks, resampling the benchmarks. Seeded, so a rebuild repeats it. */
function gapRange(at: CurvePoint[], best: CurvePoint[]): [number, number] {
  const fine = 4,
    size = TOP * fine + 1,
    n = at.length;
  const table = (points: CurvePoint[]) =>
    points.map((p) => Float64Array.from({ length: size }, (_, i) => loss(p, i / fine)));
  const tables = [table(at), table(best)];
  let seed = 0x9e3779b9;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = new Int32Array(n);
  const fit = (rows: Float64Array[]) => {
    let best = 0,
      low = Infinity;
    const search = (from: number, to: number, step: number) => {
      for (let g = Math.max(0, from); g <= Math.min(size - 1, to); g += step) {
        let x = 0;
        for (let i = 0; i < n; i++) x += rows[pick[i]][g];
        if (x < low) {
          low = x;
          best = g;
        }
      }
    };
    search(0, size - 1, fine);
    search(best - fine, best + fine, 1);
    return best / fine;
  };
  const gaps: number[] = [];
  for (let d = 0; d < DRAWS; d++) {
    for (let i = 0; i < n; i++) pick[i] = Math.floor(random() * n);
    gaps.push(fit(tables[0]) - fit(tables[1]));
  }
  gaps.sort((a, b) => a - b);
  return [gaps[Math.floor(DRAWS * 0.05)], gaps[Math.ceil(DRAWS * 0.95) - 1]];
}

/** A stated effort on the plain model: not AA's separate configurations, not an effort Priors assumed, not an estimate. */
const stated = (o: Observation) =>
  !o.variantId.includes("~") &&
  !o.details?.priorsEstimate &&
  !/effort unspecified/i.test(o.note ?? "") &&
  !SCORE_ESTIMATED.test(o.note ?? "");
const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Adds an estimate for every effort with enough shared benchmarks, and puts each published score on the effort it was
 * measured against, so a model no cost source has run at "max" still has a cost beside its score. Mutates `snap`.
 * Without curves (SI failed, or a partial run skipped it), the last estimates stay for scores that have not moved.
 */
export function applySIEfforts(
  snap: Snapshot,
  curves: ScoreCurve[] | undefined,
  previous?: Snapshot,
): { estimates: number; models: number; moved: string[] } {
  const others = (snap.estimates ?? []).filter((e) => e.benchmarkId !== SI_ID),
    variants = new Map(snap.variants.map((v) => [v.id, v]));
  const published = snap.observations.filter((o) => o.benchmarkId === SI_ID),
    moved: string[] = [];
  const done = (estimates: Estimate[]) => {
    if (others.length || estimates.length) snap.estimates = [...others, ...estimates];
    else delete snap.estimates;
    return {
      estimates: estimates.length,
      models: new Set(estimates.map((e) => variants.get(e.variantId)?.modelId)).size,
      moved,
    };
  };
  if (!curves?.length) {
    const was = new Map(
      previous?.observations.filter((o) => o.benchmarkId === SI_ID).map((o) => [o.variantId, o.value]),
    );
    const now = new Map(published.map((o) => [o.variantId, o.value]));
    return done(
      (previous?.estimates ?? []).filter(
        (e) =>
          e.benchmarkId === SI_ID &&
          variants.has(e.variantId) &&
          e.sourceVariantId &&
          now.has(e.sourceVariantId) &&
          now.get(e.sourceVariantId) === was.get(e.sourceVariantId),
      ),
    );
  }

  const curveOf = new Map(curves.map((c) => [c.benchmarkId, c])),
    lower = new Set(snap.benchmarks.filter((b) => b.higherIsBetter === false).map((b) => b.id));
  /** Model -> benchmark -> its best result at any effort, and its result at each stated one. */
  const results = new Map<string, Map<string, { best: number; efforts: Map<Effort, number> }>>();
  const ranked = new Set(published.map((o) => variants.get(o.variantId)?.modelId));
  for (const o of snap.observations) {
    const curve = curveOf.get(o.benchmarkId),
      v = variants.get(o.variantId);
    if (!curve || !v || !ranked.has(v.modelId)) continue;
    const share = o.value / curve.scaleMax,
      score = lower.has(o.benchmarkId) ? 1 - share : share;
    const boards = results.get(v.modelId) ?? results.set(v.modelId, new Map()).get(v.modelId)!;
    const board =
      boards.get(o.benchmarkId) ??
      boards.set(o.benchmarkId, { best: -Infinity, efforts: new Map() }).get(o.benchmarkId)!;
    board.best = Math.max(board.best, score);
    if (v.effort !== "default" && stated(o))
      board.efforts.set(v.effort, Math.max(board.efforts.get(v.effort) ?? -Infinity, score));
  }

  const estimates: Estimate[] = [];
  for (const row of published) {
    const modelId = variants.get(row.variantId)?.modelId,
      boards = modelId && results.get(modelId);
    if (!modelId || !boards) continue;
    const ran = (e: Effort) => [...boards].filter(([, b]) => b.efforts.has(e));
    // The top effort is the highest one that enough boards ran beside a lower one. Persistent is opt-in and few boards run it,
    // so it is compared with the top effort and never stands for the model.
    const top = EFFORT_ORDER.findLast(
      (e, at) =>
        e !== "persistent" &&
        ran(e).filter(([, b]) => EFFORT_ORDER.some((x, i) => i < at && b.efforts.has(x))).length >= MIN_SHARED,
    );
    if (!top) continue;
    const topId = `${modelId}@${top}`;
    if (!variants.has(topId)) continue;
    if (row.variantId !== topId) {
      moved.push(`${row.variantId} to ${top}`);
      row.variantId = topId;
    }
    row.note = `one score per model, shown at ${top}`;
    for (const effort of EFFORT_ORDER) {
      const variantId = `${modelId}@${effort}`;
      const shared =
        effort === top || !variants.has(variantId) ? [] : ran(effort).filter(([, b]) => b.efforts.has(top));
      if (shared.length < MIN_SHARED) continue;
      const points = (of: (b: { best: number; efforts: Map<Effort, number> }) => number) =>
        shared.map(([id, b]): CurvePoint => ({ curve: curveOf.get(id)!, score: of(b) }));
      const at = points((b) => b.efforts.get(effort)!),
        best = points((b) => b.best);
      const gap = Math.min(0, fitCapability(at) - fitCapability(best)),
        value = round(row.value + gap);
      const [lo, hi] = gapRange(at, best);
      estimates.push({
        benchmarkId: SI_ID,
        variantId,
        value,
        estimateKind: "effort-fit",
        sourceVariantId: topId,
        sourceUrl: row.sourceUrl,
        pairs: shared.length,
        evidence: [],
        ...(row.ci
          ? {
              range: [
                round(value - Math.hypot(row.value - row.ci[0], gap - Math.min(lo, gap))),
                round(value + Math.hypot(row.ci[1] - row.value, Math.max(hi, gap) - gap)),
              ] as [number, number],
            }
          : {}),
      });
    }
  }
  return done(estimates);
}
