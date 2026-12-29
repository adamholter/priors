/** What the methodology pages draw, computed from today's snapshot with the same functions the rankings and the directory use. */
import { curveAt, mixAt, pickThree, type FigCurve } from "./figure-math";
import { factsOf } from "@/data/benchmark-facts";
import { sizeOf } from "@/data/benchmark-size";
import { loadSnapshot } from "@/data/load";
import type { Benchmark, Snapshot } from "@/data/types";
import {
  computeIndex,
  defaultConfig,
  EPOCH_ECI,
  selectVariants,
  type RankedVariant,
  type ScoringFit,
  type ScoringMethod,
} from "@/engine";
import { formatBenchValue } from "@/lib/benchmark-format";
import { benchmarkCommunity } from "@/lib/benchmark-community";
import { directoryItems, starIds } from "@/lib/benchmark-page";
import { recommendedScore, STAR_LIFT, USE_LIFT } from "@/lib/benchmark-recommended";
import { planPrices } from "@/lib/plan-prices";
import { encodeIndices, prettyQuery } from "@/lib/url";
import {
  defaultQuality,
  EPOCH_VERIFIED,
  FRONTIER_RELEASE_DATE,
  PREFERRED,
  QUALITY_ADJUST,
  QUALITY_FACTORS,
  QUALITY_WEIGHTS,
  RECOMMENDED_NAME,
  SIZE_MAX_RUNS,
  SIZE_VOTE,
} from "@/onboarding/quality";
import type { Bench, BenchData, CostExample, ScoringData, SpeedExample, Traced } from "./method-types";

const TOP = 10;
const label = (r: RankedVariant) => `${r.model.name}${r.variant.effort === "default" ? "" : ` ${r.variant.effort}`}`;

export async function scoringData(): Promise<ScoringData | undefined> {
  const snapshot = await loadSnapshot();
  if (!snapshot) return undefined;
  const config = { ...defaultConfig(snapshot), variants: "all" as const };
  const run = (scoring?: ScoringMethod) => {
    const r = computeIndex(snapshot, { ...config, scoring });
    return { fit: r.fit, shares: r.benchmarks, best: selectVariants(r.ranked, "best") };
  };
  const A = run(),
    I = run("irt"),
    E = run("eci");
  const average = A.best.slice(0, TOP),
    irt = I.best.slice(0, TOP),
    eci = E.best.slice(0, TOP);
  const names = new Map(snapshot.benchmarks.map((b) => [b.id, b.name]));
  const curvesOf = (fit?: ScoringFit): FigCurve[] =>
    (fit?.curves ?? []).map((c) => ({
      id: c.benchmarkId,
      name: names.get(c.benchmarkId) ?? c.benchmarkId,
      slope: c.slope / fit!.scale,
      difficulty: fit!.shift + fit!.scale * c.difficulty,
      floor: c.floor,
      share: c.share,
    }));
  const irtCurves = curvesOf(I.fit),
    eciCurves = curvesOf(E.fit),
    picked = pickThree(irtCurves).map((c) => c.id);
  const scoresOn = (rows: RankedVariant[], x: (r: RankedVariant) => number) =>
    picked.map((id) =>
      rows.flatMap((r) => {
        const v = r.values.find((b) => b.benchmarkId === id);
        return v && !v.estimated ? [{ name: label(r), x: x(r), y: v.value }] : [];
      }),
    );
  const irtTop = irt[0]?.method?.theta ?? 0,
    abilities = I.best.map((r) => r.method?.theta ?? 0);
  const irtX: [number, number] = [
    Math.floor(Math.max(Math.min(...abilities), -2.5) * 10 - 1) / 10,
    Math.ceil(Math.min(Math.max(irtTop, ...irtCurves.map((c) => c.difficulty)), irtTop + 2) * 10 + 4) / 10,
  ];
  let ceiling = irtTop + 0.5;
  while (ceiling < irtTop + 4 && mixAt(irtCurves, ceiling) < 96) ceiling += 0.1;
  const eciTop = eci[0]?.score ?? 150,
    eciScores = E.best.map((r) => r.score);
  const eciX: [number, number] = [
    Math.floor(Math.max(Math.min(...eciScores), eciTop - 60) / 5) * 5,
    Math.ceil((Math.min(Math.max(eciTop, ...eciCurves.map((c) => c.difficulty)), eciTop + 40) + 4) / 5) * 5,
  ];
  const epochBy = new Map(
    snapshot.observations.filter((o) => o.benchmarkId === EPOCH_ECI).map((o) => [o.variantId, o.value]),
  );
  const eciRows = eci.map((r) => ({
    name: label(r),
    score: r.score,
    range: r.method!.range,
    other: epochBy.get(r.variant.id),
  }));
  const weight = A.shares.reduce((t, s) => t + s.share, 0);
  const partsOf = (m: RankedVariant) => {
    const parts = A.shares.flatMap((s) => {
      const v = m.values.find((b) => b.benchmarkId === s.benchmark.id);
      return v ? [{ name: s.benchmark.name, share: s.share / weight, value: v.value, estimated: v.estimated }] : [];
    });
    // Drawn only when the parts shown add up to the score shown.
    return parts.length === A.shares.length &&
      Math.abs(parts.reduce((t, p) => t + p.share * p.value, 0) - m.score) < 0.06
      ? parts
      : undefined;
  };
  const color = new Map(snapshot.labs.map((l) => [l.id, l.color]));
  const traced = (modelId: string): Traced | undefined => {
    const at = (rows: RankedVariant[]) => rows.findIndex((r) => r.model.id === modelId);
    const a = A.best[at(A.best)],
      i = I.best[at(I.best)],
      e = E.best[at(E.best)];
    if (!a || !i?.method || !e?.method) return undefined;
    const ability = i.method.theta ?? 0;
    const steps = irtCurves.map((curve) => {
      const v = i.values.find((b) => b.benchmarkId === curve.id);
      return { curve, reading: curveAt(curve, ability), actual: v && !v.estimated ? v.value : undefined };
    });
    return {
      id: modelId,
      name: a.model.name,
      labId: a.model.labId,
      color: color.get(a.model.labId) ?? "",
      average: { label: label(a), score: a.score, rank: at(A.best) + 1, parts: partsOf(a) },
      irt: {
        label: label(i),
        score: i.score,
        rank: at(I.best) + 1,
        range: i.method.range,
        ability,
        steps,
        average: steps.every((s) => s.actual != null) ? i.method.average : undefined,
      },
      eci: {
        label: label(e),
        score: e.score,
        rank: at(E.best) + 1,
        range: e.method.range,
        theta: e.method.theta ?? 0,
        other: epochBy.get(e.variant.id),
      },
    };
  };
  const ids = [...new Set([...average, ...irt, ...eci].map((r) => r.model.id))];
  const models = ids.flatMap((id) => traced(id) ?? []).sort((x, y) => x.average.rank - y.average.rank);
  const star = irt[0],
    starEci = star && E.best.find((r) => r.variant.id === star.variant.id);
  const hardest = eciCurves.reduce((a, c) => (c.difficulty > a.difficulty ? c : a), eciCurves[0]);
  const epoch = snapshot.benchmarks.find((b) => b.id === EPOCH_ECI);
  const row = (r: RankedVariant) => ({ name: label(r), score: r.score, range: r.method?.range });
  const open = (scoring: ScoringMethod) =>
    `/builder?${prettyQuery(encodeIndices([{ ...config, name: "General frontier", scoring }]))}`;
  const leader = models[0],
    starTraced = models.find((m) => m.id === star?.model.id) ?? leader;
  if (!leader) return undefined;
  return {
    date: snapshot.date,
    topN: TOP,
    figures: irtCurves.length > 0 && eciCurves.length > 0 && irt.length > 0 && eci.length > 0,
    table: { average: average.map(row), irt: irt.map(row), eci: eci.map(row) },
    models,
    leader,
    star: starTraced,
    irtCount: I.best.length,
    irtCurves,
    eciCurves,
    picked,
    irtPoints: scoresOn(I.best, (r) => r.method?.theta ?? 0),
    eciPoints: scoresOn(E.best, (r) => r.score),
    irtX,
    irtTop,
    eciX,
    eciTop,
    eciRows,
    far: hardest && hardest.difficulty > eciTop ? { name: hardest.name, difficulty: hardest.difficulty } : undefined,
    epoch: epoch ? { id: epoch.id, name: epoch.name } : undefined,
    irtAll: I.best.map((r) => ({ name: label(r), x: r.method?.theta ?? 0, y: r.score })),
    eciAll: E.best.map((r) => ({ name: label(r), x: r.method?.theta ?? 0, y: r.score })),
    line: E.fit ? { scale: E.fit.scale, shift: E.fit.shift } : { scale: 1, shift: 0 },
    ceiling,
    starEci: starEci?.method ? { theta: starEci.method.theta ?? 0, score: starEci.score } : undefined,
    open: { irt: open("irt"), eci: open("eci") },
  };
}

/** The 0 to 100 scale quality measures headroom on, for units that have one (`src/onboarding/quality.ts`). */
function normalized(b: Benchmark, v: number): number | undefined {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  if (b.normalization?.kind === "linear") {
    const { min, max } = b.normalization;
    if (max <= min) return undefined;
    const n = ((v - min) / (max - min)) * 100;
    return clamp(b.higherIsBetter ? n : 100 - n);
  }
  if (b.unit === "percent") return clamp(b.higherIsBetter ? v : 100 - v);
  if (b.id === "aa-omniscience") return clamp((v + 100) / 2);
  return undefined;
}

const SHOWN = 60;

export async function benchData(): Promise<BenchData | undefined> {
  const snapshot: Snapshot | null | undefined = await loadSnapshot();
  if (!snapshot) return undefined;
  const quality = new Map(defaultQuality(snapshot).map((q) => [q.id, q]));
  const community = await benchmarkCommunity(starIds(snapshot));
  const items = directoryItems(snapshot, quality, community).filter((x) => !x.variantOf);
  const byId = new Map(snapshot.benchmarks.map((b) => [b.id, b])),
    modelName = new Map(snapshot.models.map((m) => [m.id, m.name]));
  const llms = new Set(snapshot.models.filter((m) => m.kind === "llm").map((m) => m.id));
  const wanted = new Set(items.map((x) => x.id)),
    rows = new Map<string, Map<string, number[]>>();
  for (const o of snapshot.observations)
    if (wanted.has(o.benchmarkId)) {
      const m = o.variantId.split("@")[0],
        per = rows.get(o.benchmarkId) ?? rows.set(o.benchmarkId, new Map()).get(o.benchmarkId)!;
      (per.get(m) ?? per.set(m, []).get(m)!).push(o.value);
    }
  const all: Bench[] = items.flatMap((x) => {
    const q = quality.get(x.id),
      b = byId.get(x.id);
    if (!q || !b) return [];
    const per = rows.get(x.id) ?? new Map<string, number[]>(),
      facts = factsOf(b),
      size = sizeOf(b);
    const scores = [...per.values()]
      .flatMap((vs) => {
        const n = vs.map((v) => normalized(b, v)).filter((v): v is number => v != null);
        return n.length ? [Math.round(Math.max(...n) * 10) / 10] : [];
      })
      .sort((p, r) => p - r);
    const measured = [...per.keys()].filter((id) => llms.has(id)).length;
    const age = q.releaseDate
      ? Math.max(0, Math.round((Date.parse(snapshot.date) - Date.parse(`${q.releaseDate}T12:00:00Z`)) / 86_400_000))
      : undefined;
    const inputs: Partial<Record<string, number>> = {
      recency: age,
      breadth: measured,
      frontier: b.newModels?.medianDays,
      size: size
        ? size.votes
          ? size.tasks * SIZE_VOTE
          : size.tasks * Math.sqrt(Math.min(SIZE_MAX_RUNS, Math.max(1, size.runs ?? 1)))
        : undefined,
    };
    const factors = q.factors.map((f) => {
      const share = f.id === "efforts" ? f.summary.match(/^(\d+) of (\d+) models/) : null;
      const input =
        f.id === "efforts"
          ? share
            ? (Number(share[1]) / Number(share[2])) * 100
            : f.summary === "One effort per model"
              ? 0
              : undefined
          : f.id === "objectivity" || f.id === "saturation"
            ? f.score
            : inputs[f.id];
      return { id: f.id, score: f.score, points: f.points, summary: f.summary, detail: f.detail, x: input };
    });
    const best = b.higherIsBetter === false ? Math.min : Math.max;
    const top = [...per]
      .map(([m, vs]) => ({ m, v: best(...vs) }))
      .sort((p, r) => (b.higherIsBetter === false ? p.v - r.v : r.v - p.v))[0];
    return [
      {
        id: x.id,
        name: x.name,
        score: q.score,
        base: q.baseScore,
        factors,
        adjustments: q.adjustments.map((a) => ({ label: a.label, points: a.points })),
        models: x.models,
        uses: x.uses,
        top:
          x.leader && top
            ? { model: modelName.get(top.m) ?? x.leader.name, value: formatBenchValue(b, top.v) }
            : undefined,
        testSet: q.testSet,
        refreshed: !!facts.refreshed,
        scores: scores.length >= 3 ? scores : undefined,
      },
    ];
  });
  const order = new Map(items.map((x) => [x.id, recommendedScore(x)])),
    superseded = new Set(items.filter((x) => x.superseded).map((x) => x.id));
  const list = all.filter((b) => !superseded.has(b.id)).sort((a, b) => order.get(b.id)! - order.get(a.id)!);
  const inputsOf = (id: string) =>
    all.flatMap((b) => {
      const x = b.factors.find((f) => f.id === id)?.x;
      return x == null ? [] : [Math.round(x * 10) / 10];
    });
  const testSet = { private: 0, partial: 0, public: 0, unknown: 0 };
  for (const b of all) testSet[b.testSet]++;
  // The headroom pair comes from benchmarks of ability with a percent score: usage, uptime and cost boards would show nothing about room to improve.
  const exam = (b: Bench) => {
    const x = byId.get(b.id)!;
    return (
      x.unit === "percent" &&
      x.higherIsBetter !== false &&
      !["cost", "speed", "reliability", "preference", "composite", "other", "behavior"].includes(x.category)
    );
  };
  const room = all.filter((b) => !superseded.has(b.id) && (b.scores?.length ?? 0) >= 40 && exam(b)),
    headroomOf = (b: Bench) => b.factors.find((f) => f.id === "saturation")!.score;
  const names = new Map(snapshot.benchmarks.map((b) => [b.id, b.name]));

  // Cost and speed examples: the default mix's best models, as Artificial Analysis measured them.
  const best = selectVariants(computeIndex(snapshot, { ...defaultConfig(snapshot), variants: "all" }).ranked, "best");
  const prices = new Map(planPrices(snapshot).models.map((m) => [m.id, m])),
    color = new Map(snapshot.labs.map((l) => [l.id, l.color]));
  const apiCost = new Map(
    snapshot.observations
      .filter((o) => o.benchmarkId === "aa-cost-per-task-index" && !o.details?.priorsEstimate)
      .map((o) => [o.variantId, o.value]),
  );
  const nameOf = (r: RankedVariant) => ({
    id: r.variant.id,
    name: label(r),
    labId: r.model.labId,
    color: color.get(r.model.labId) ?? "",
  });
  const priced = (r: RankedVariant): CostExample[] => {
    const api = apiCost.get(r.variant.id),
      p = prices.get(r.model.id);
    return api && p
      ? [
          {
            ...nameOf(r),
            api,
            ratio: p.ratio,
            plan: p.plan,
            fee: p.feeUsd,
            free: !!p.free,
            paid: p.paid ? { plan: p.paid.plan, ratio: p.paid.ratio, fee: p.paid.feeUsd } : undefined,
          },
        ]
      : [];
  };
  const paidTop = best
      .flatMap(priced)
      .filter((c) => !c.free)
      .slice(0, 8),
    freeOne = best.flatMap(priced).find((c) => c.free && c.paid);
  const speedOf = new Map(
    snapshot.observations.filter((o) => o.benchmarkId === "aa-output-speed").map((o) => [o.variantId, o.value]),
  );
  const aaIndex = snapshot.benchmarks
    .filter((b) => b.id.startsWith("aa-intelligence-index"))
    .sort((a, b) => b.id.localeCompare(a.id))[0]?.id;
  const timed = new Map(snapshot.observations.filter((o) => o.benchmarkId === aaIndex).map((o) => [o.variantId, o]));
  const speed: SpeedExample[] = best
    .flatMap((r) => {
      const o = timed.get(r.variant.id),
        s = speedOf.get(r.variant.id),
        seconds = o?.details?.estimatedDecodeSecondsPerTask;
      // Shown only where Artificial Analysis' time is its tokens over its speed, so the sum on screen adds up.
      return o?.outputTokens && s && typeof seconds === "number" && Math.abs(o.outputTokens / s - seconds) < 1
        ? [{ ...nameOf(r), tokens: o.outputTokens, speed: s, seconds }]
        : [];
    })
    .slice(0, 8);
  const shownModels = new Set(best.slice(0, 30).map((r) => r.model.id));
  const tiers = (snapshot.speedTiers?.rates ?? []).flatMap((t) =>
    t.speedMultiple && shownModels.has(t.modelId)
      ? [
          {
            model: modelName.get(t.modelId) ?? t.modelId,
            tier: t.tier[0].toUpperCase() + t.tier.slice(1),
            speed: t.speedMultiple,
            price: t.priceMultiple,
            source: t.speedSource ?? "",
          },
        ]
      : [],
  );

  return {
    date: snapshot.date,
    parts: QUALITY_FACTORS.map((f) => ({
      id: f.id,
      name: f.name,
      ask: f.ask,
      how: f.how,
      weight: QUALITY_WEIGHTS[f.id],
    })),
    preferred: PREFERRED.flatMap((id) => names.get(id) ?? []),
    epoch: [...new Set(EPOCH_VERIFIED.flatMap((id) => names.get(id) ?? []))],
    adjust: QUALITY_ADJUST,
    frontierDate: FRONTIER_RELEASE_DATE,
    recommendedName: RECOMMENDED_NAME,
    useLift: USE_LIFT,
    starLift: STAR_LIFT,
    hasUses: community.uses.size > 0,
    total: all.length,
    list: list.slice(0, SHOWN),
    rules: {
      recency: inputsOf("recency"),
      size: inputsOf("size"),
      breadth: inputsOf("breadth"),
      efforts: inputsOf("efforts"),
      frontier: inputsOf("frontier"),
      objectivity: inputsOf("objectivity"),
      testSet,
      headroom: {
        full: [...room].sort((a, b) => headroomOf(a) - headroomOf(b))[0],
        open: [...room].sort((a, b) => headroomOf(b) - headroomOf(a))[0],
      },
    },
    cost: freeOne ? [...paidTop, freeOne] : paidTop,
    speed,
    tiers,
  };
}
