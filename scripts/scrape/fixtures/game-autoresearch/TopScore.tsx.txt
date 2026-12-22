import { useRef, useState } from "react";
import { useAgentView } from "../../view";
import { Table } from "../shared/text";
import { modelStyle } from "./colors";
import { useWidth } from "./Frontier13";
import raw from "./top-scores.json";
import budgetRaw from "./budget.json";
import poly13Raw from "./polytopia13.json";
import generalsRaw from "./generals-tournament.json";
import hexRaw from "./hex13.json";
import { starterHoursFor } from "./CostMultiplier";

// Overall model ranking (Figure 1) in estimated training-compute advantage to achieve the same Elo across the
// five RL training tasks: Polytopia empty file, Polytopia starter recipes, Pokémon 3v3, Generals.io, and Hex 13×13.
// Calibration and sensitivity analysis: reports/compute-advantage-fig1-2026-12-21/calibrate.py.
//
// Each task is expressed as a training-compute multiplier relative to the original ten reference models' geometric mean
// (1.0× = average of the ten reference models; 2.0× = achieves the same Elo with half as much training compute;
// ratios between any two models are invariant to the reference choice). Adding newer models such as GPT-6.3 Astra
// scores them against the same frozen reference anchors (with Generals recomputed over the ten reference models after
// the 21-network tournament refit):
//   - Polytopia empty & starter: direct inversion of the measured 82-network Polytopia PPO starter curve (10 min–64 h).
//   - Pokémon 3v3, Generals, Hex 13×13: locally log-linear Elo-to-compute conversion 2^((Elo - mean) / beta), using
//     empirical Elo-per-doubling slopes estimated from retained same-recipe runs and throughput/checkpoint curves.
// A model's overall compute advantage is the geometric mean across its five RL tasks, with ±1 cross-task geometric
// standard error whiskers: exp(mean(log M) ± SE(log M)).

type TopScoresData = {
  tasks: {
    id: string;
    name: string;
    game: string;
    unit: string;
    sessions: number;
    scores: Record<string, number>;
  }[];
};

type BudgetRecipe = {
  model: string;
  cell: string;
  broken: boolean;
  multiplier1h: number | null;
  curve: { hours: number; elo: number }[];
};

type Poly13Data = {
  models: { label: string; final: { elo: number; ci: [number, number] } }[];
  refs: Record<string, number>;
};

export const TRAINING_TASKS = [
  "poly_empty",
  "recipe8",
  "poke",
  "generals_t",
  "hex",
] as const;

export type TrainingTaskId = (typeof TRAINING_TASKS)[number];

export type Row = {
  model: string;
  multiplier: number;
  lo: number;
  hi: number;
  log2: number;
  seLog2: number;
  each: (number | null)[];
};

const TOP_SCORES = raw as unknown as TopScoresData;
const BUDGET = budgetRaw as unknown as {
  recipes: BudgetRecipe[];
  fill?: BudgetRecipe[];
};
const POLY13 = poly13Raw as unknown as Poly13Data;
const GENERALS = generalsRaw as unknown as {
  rows: { model: string; elo: number }[];
};
const HEX = hexRaw as unknown as {
  models: { model: string; elo: number }[];
};

const budgetModel = (mo: string) =>
  mo === "Opus 5.5" ? "Claude Opus 5.5" : mo;
const CRASH_MULT = 0.5;
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const gmean = (v: number[]) => Math.exp(mean(v.map((x) => Math.log(x))));

// Measured 82-network Polytopia starter power law (frontier scale, reports/polytopia/compute-multipliers-2026-11-20/curve.json).
const POLY_FIT = { einf: 568.43, b: 522.51, alpha: 0.28036 };
const polyFitHours = (eloFrontier: number) =>
  (POLY_FIT.b / Math.max(POLY_FIT.einf - eloFrontier, 1e-9)) **
  (1 / POLY_FIT.alpha);

// Offset from polytopia13.json pooled scale to the frontier starter curve via shared starter-65m (-207.9) and starter-200m (0.0).
const POLY13_OFFSET =
  (POLY13.refs["starter-65m"] - -207.9 + (POLY13.refs["starter-200m"] - 0.0)) /
  2;
const POLY13_PPO15_H = polyFitHours(0 - POLY13_OFFSET);

const polyEmptyStarterMult = (elo: number) =>
  polyFitHours(elo - POLY13_OFFSET) / POLY13_PPO15_H;

const scoreToElo = (score: number) => {
  const p = Math.min(Math.max(score / 100, 1e-6), 1 - 1e-6);
  return 400 * Math.log10(p / (1 - p));
};

// Original ten reference models from November 2026. Later models (e.g. GPT-6.3 Astra) score against the same anchors.
const REFERENCE_MODELS = [
  "Gemini 4 Neon",
  "Claude Fable 5.2",
  "Gemini 4 Carbon",
  "GPT-6.2 Sol",
  "GPT-6.2 Astra",
  "GPT-6 Astra",
  "GPT-6.1 Sol",
  "Claude Opus 5.5",
  "DeepSeek V4.1 Flash",
  "Kimi K3.1 Pro",
];

// Frozen cell offsets for the five researched Polytopia budget cells (1 h and 8 h).
const CELL_OFFSETS: Record<"1h" | "8h", Record<string, number>> = {
  "1h": {
    "$2.90": 0.146952658206,
    "$8.70": -0.010457718437,
    $23: -0.009175502062,
    "$8.70, 2 h limit": 0.020613940092,
    "$8.70, 4 h limit": -0.147933377799,
  },
  "8h": {
    "$2.90": 0.043603072642,
    "$8.70": 0.496266981517,
    $23: -0.334910462831,
    "$8.70, 2 h limit": 0.087929094771,
    "$8.70, 4 h limit": -0.292888686099,
  },
};

// Empirical Elo-per-doubling slopes for the three slope-calibrated games (reports/compute-advantage-fig1-2026-12-21/calibrate.py):
//   poke:       25.37 Elo/doubling (WLS FE over 10 identical-hash researched recipes reaching > +50 Elo, n = 26 runs)
//   generals_t: 140.0 Elo/doubling (converging slowsim BT/ticks 147–164, 21-net fast/slow split 147, suite checkpoints 115)
//   hex:        164.4 Elo/doubling (WLS FE over Hex 13×13 self-play recipes 10–27 min vs 60 min; Jones 2021 = 153.5)
const ELO_PER_DOUBLING: Record<"poke" | "generals_t" | "hex", number> = {
  poke: 25.37,
  generals_t: 140.0,
  hex: 164.4,
};

// Frozen reference anchors (1.0× = geometric mean of the original ten reference models on each task).
// Generals mean updated to 1106.85 over those ten models after the 21-network tournament refit with GPT-6.3 Astra.
const ANCHORS = {
  poly_empty_starter_gmean: 1.3021055059,
  recipe8_starter_gmean: 0.8730173036,
  poke_mean_elo: 132.3974551426,
  generals_mean_elo: 1106.85,
  hex_mean_elo: -587.5,
};

// Compute cell-adjusted Polytopia recipe8 multipliers (vs unmodified starter).
type CellObs = { model: string; cell: string; y: number };
const obs1h: CellObs[] = [];
const obs8h: CellObs[] = [];
for (const r of [...BUDGET.recipes, ...(BUDGET.fill ?? [])]) {
  if (r.cell === "zero-shot") continue;
  const model = budgetModel(r.model);
  const end = r.curve[r.curve.length - 1];
  const m1 = r.broken || r.multiplier1h === null ? CRASH_MULT : r.multiplier1h;
  const m8 =
    r.broken || !end ? CRASH_MULT : starterHoursFor(end.elo).hours / end.hours;
  obs1h.push({ model, cell: r.cell, y: Math.log(m1) });
  obs8h.push({ model, cell: r.cell, y: Math.log(m8) });
}
function frozenEffect(
  obs: CellObs[],
  offsets: Record<string, number>,
  model: string,
) {
  const mine = obs.filter(
    (o) => o.model === model && offsets[o.cell] !== undefined,
  );
  return mine.length ? mean(mine.map((o) => o.y - offsets[o.cell])) : undefined;
}
const RECIPE_STARTER: Record<string, number> = {};
for (const m of new Set(obs8h.map((o) => o.model))) {
  const e1 = frozenEffect(obs1h, CELL_OFFSETS["1h"], m);
  const e8 = frozenEffect(obs8h, CELL_OFFSETS["8h"], m);
  if (e1 !== undefined && e8 !== undefined)
    RECIPE_STARTER[m] = Math.exp((e1 + e8) / 2);
}

// Raw per-task values by model.
const POLY_EMPTY_ELO: Record<string, number> = Object.fromEntries(
  POLY13.models.map((m) => [m.label, m.final.elo]),
);
const POKE_SCORE: Record<string, number> =
  TOP_SCORES.tasks.find((t) => t.id === "poke")?.scores ?? {};
const GENERALS_ELO: Record<string, number> = Object.fromEntries(
  GENERALS.rows.map((r) => [r.model, r.elo]),
);
const HEX_ELO: Record<string, number> = Object.fromEntries(
  HEX.models.map((r) => [r.model, r.elo]),
);

// Convert any task's raw value into compute multiplier relative to the ten-model reference average (1.0×).
function taskMultiplier(id: TrainingTaskId, model: string): number | null {
  if (id === "poly_empty") {
    const elo = POLY_EMPTY_ELO[model];
    return elo === undefined
      ? null
      : polyEmptyStarterMult(elo) / ANCHORS.poly_empty_starter_gmean;
  }
  if (id === "recipe8") {
    const m = RECIPE_STARTER[model];
    return m === undefined ? null : m / ANCHORS.recipe8_starter_gmean;
  }
  if (id === "poke") {
    const sc = POKE_SCORE[model];
    return sc === undefined
      ? null
      : 2 ** ((scoreToElo(sc) - ANCHORS.poke_mean_elo) / ELO_PER_DOUBLING.poke);
  }
  if (id === "generals_t") {
    const elo = GENERALS_ELO[model];
    return elo === undefined
      ? null
      : 2 ** ((elo - ANCHORS.generals_mean_elo) / ELO_PER_DOUBLING.generals_t);
  }
  const elo = HEX_ELO[model];
  return elo === undefined
    ? null
    : 2 ** ((elo - ANCHORS.hex_mean_elo) / ELO_PER_DOUBLING.hex);
}

// Dev-only check that reference anchors stay synchronized with the JSON data.
if (import.meta.env?.DEV) {
  const peGm = gmean(
    REFERENCE_MODELS.map((m) => polyEmptyStarterMult(POLY_EMPTY_ELO[m])),
  );
  const r8Gm = gmean(REFERENCE_MODELS.map((m) => RECIPE_STARTER[m]));
  const pkMu = mean(REFERENCE_MODELS.map((m) => scoreToElo(POKE_SCORE[m])));
  const genMu = mean(REFERENCE_MODELS.map((m) => GENERALS_ELO[m]));
  const hexMu = mean(REFERENCE_MODELS.map((m) => HEX_ELO[m]));
  const off = (a: number, b: number) => Math.abs(a - b) > 1e-4;
  if (
    off(peGm, ANCHORS.poly_empty_starter_gmean) ||
    off(r8Gm, ANCHORS.recipe8_starter_gmean) ||
    off(pkMu, ANCHORS.poke_mean_elo) ||
    off(genMu, ANCHORS.generals_mean_elo) ||
    off(hexMu, ANCHORS.hex_mean_elo)
  ) {
    console.warn("TopScore: reference anchors drifted from JSON data", {
      peGm,
      r8Gm,
      pkMu,
      genMu,
      hexMu,
    });
  }
}

const SHORT_TASK: Record<TrainingTaskId, string> = {
  poly_empty: "Polytopia empty",
  recipe8: "Polytopia starter",
  poke: "Pokémon 3v3",
  generals_t: "Generals",
  hex: "Hex 13×13",
};

const TASK_HEAD: Record<TrainingTaskId, [string, string]> = {
  poly_empty: ["", "empty"],
  recipe8: ["", "starter"],
  poke: ["Pokémon", "3v3"],
  generals_t: ["Generals", "tourney"],
  hex: ["Hex", "13×13"],
};

export function fmtMult(v: number, headline = false): string {
  if (!headline && v < 0.095) return "<0.1×";
  return v >= 9.95 ? `${Math.round(v)}×` : `${v.toFixed(1)}×`;
}

function fmtRaw(id: TrainingTaskId, model: string): string {
  if (id === "poly_empty") {
    const elo = POLY_EMPTY_ELO[model];
    const sm = polyEmptyStarterMult(elo);
    return `${elo >= 0 ? "+" : ""}${elo} Elo (${fmtMult(sm)} starter)`;
  }
  if (id === "recipe8") {
    return `${RECIPE_STARTER[model].toFixed(1)}× starter`;
  }
  if (id === "poke") {
    const sc = POKE_SCORE[model];
    const elo = scoreToElo(sc);
    return `${sc.toFixed(1)}% (${elo >= 0 ? "+" : ""}${elo.toFixed(0)} Elo)`;
  }
  if (id === "generals_t") {
    return `${GENERALS_ELO[model].toFixed(0)} Elo`;
  }
  const elo = HEX_ELO[model];
  return `${elo >= 0 ? "+" : ""}${elo.toFixed(0)} Elo`;
}

// Every model with all five RL training tasks, ranked by geometric-mean compute advantage.
const ALL_CANDIDATES = [
  ...new Set([
    ...Object.keys(POLY_EMPTY_ELO),
    ...Object.keys(HEX_ELO),
    ...REFERENCE_MODELS,
  ]),
];

export const COMPUTE_RANKING: Row[] = ALL_CANDIDATES.filter((mo) =>
  TRAINING_TASKS.every((id) => taskMultiplier(id, mo) !== null),
)
  .map((mo) => {
    const each = TRAINING_TASKS.map((id) => taskMultiplier(id, mo));
    const have = each.filter((v): v is number => v !== null);
    const logs = have.map((v) => Math.log(v));
    const mu = mean(logs);
    const se = Math.sqrt(
      logs.reduce((acc, x) => acc + (x - mu) ** 2, 0) /
        (logs.length - 1) /
        logs.length,
    );
    return {
      model: mo,
      multiplier: Math.exp(mu),
      lo: Math.exp(mu - se),
      hi: Math.exp(mu + se),
      log2: mu / Math.LN2,
      seLog2: se / Math.LN2,
      each,
    };
  })
  .sort((a, b) => b.multiplier - a.multiplier);

export type TrainingSummary = {
  multiplier: number;
  lo: number;
  hi: number;
  log2: number;
  seLog2: number;
  n: number;
  full: boolean;
  tasks: {
    id: TrainingTaskId;
    label: string;
    multiplier: number;
    raw: string;
  }[];
};

// Summary across available RL training tasks for any model (used by ForecastScatter and CapabilityTimeline).
// Pass fallbackPolyEmptyElo for historical releases evaluated only on Polytopia empty (capability-timeline.json).
export function trainingSummary(
  model: string,
  fallbackPolyEmptyElo?: number,
): TrainingSummary | null {
  const tasks: TrainingSummary["tasks"] = [];
  for (const id of TRAINING_TASKS) {
    let m = taskMultiplier(id, model);
    let rawStr: string | null = null;
    if (m === null && id === "poly_empty" && fallbackPolyEmptyElo !== undefined) {
      const sm = polyEmptyStarterMult(fallbackPolyEmptyElo);
      m = sm / ANCHORS.poly_empty_starter_gmean;
      rawStr = `${fallbackPolyEmptyElo >= 0 ? "+" : ""}${fallbackPolyEmptyElo} Elo (${fmtMult(sm)} starter)`;
    }
    if (m === null) continue;
    tasks.push({
      id,
      label: SHORT_TASK[id],
      multiplier: m,
      raw: rawStr ?? fmtRaw(id, model),
    });
  }
  if (!tasks.length) return null;
  const logs = tasks.map((t) => Math.log(t.multiplier));
  const mu = mean(logs);
  const se =
    logs.length > 1
      ? Math.sqrt(
          logs.reduce((acc, x) => acc + (x - mu) ** 2, 0) /
            (logs.length - 1) /
            logs.length,
        )
      : 0;
  return {
    multiplier: Math.exp(mu),
    lo: Math.exp(mu - se),
    hi: Math.exp(mu + se),
    log2: mu / Math.LN2,
    seLog2: se / Math.LN2,
    n: tasks.length,
    full: tasks.length === TRAINING_TASKS.length,
    tasks,
  };
}

// Featured models keep their post color; light greys get legible dark-ink weight.
function markColor(model: string) {
  const c = modelStyle(model).color;
  return c === "#b5b5b5" || c === "#bdbdbd" || c === "#9a9a9a" ? "#575752" : c;
}

// Quiet symmetric diverging ramp around 1.0× in log2 space (±3.5 doublings):
// above 1× -> pale cool slate (#b0c6df); below 1× -> pale warm stone (#eadbd0); 1× -> #f7f7f8.
const CELL_MID = [247, 247, 248];
const CELL_HI = [174, 196, 222];
const CELL_LO = [236, 221, 209];
function cellFill(mult: number) {
  const d = Math.log2(Math.max(mult, 1e-4));
  const t = Math.min(1, Math.abs(d) / 3.5);
  const target = d >= 0 ? CELL_HI : CELL_LO;
  return `rgb(${CELL_MID.map((a, i) => Math.round(a + (target[i] - a) * t)).join(",")})`;
}

export default function TopScore() {
  const agent = useAgentView();
  const ref = useRef<HTMLDivElement>(null);
  const W = useWidth(ref);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const rows = COMPUTE_RANKING;

  if (agent) {
    return (
      <Table
        head={[
          "#",
          "Model",
          "Compute advantage (1× = Oct 2026 frontier avg)",
          "±1 geometric SE across tasks",
          ...TRAINING_TASKS.map((id) => `${SHORT_TASK[id]} (mult; raw)`),
        ]}
        align={["r", "l", "r", "r", ...TRAINING_TASKS.map(() => "r" as const)]}
        rows={rows.map((r, i) => [
          i + 1,
          r.model,
          fmtMult(r.multiplier, true),
          `${fmtMult(r.lo, true)}–${fmtMult(r.hi, true)}`,
          ...TRAINING_TASKS.map((id, j) => {
            const v = r.each[j];
            return v === null
              ? "not run"
              : `${fmtMult(v)} (${fmtRaw(id, r.model)})`;
          }),
        ])}
      />
    );
  }

  // Wide: rank · name · log2 dot plot · compute adv · five per-task multiplier cells.
  const narrow = W < 600;
  const L0 = -3; // 1/8×
  const L1 = 4.2; // ~18× (fits GPT-6.3 Astra's 15.6× upper whisker cleanly)
  const rowH = narrow ? 42 : 31;
  const cellW = 46;
  const cellGap = 3;
  const cellsGap = 14;
  const cellsW = narrow
    ? 0
    : TRAINING_TASKS.length * cellW + (TRAINING_TASKS.length - 1) * cellGap;
  const scoreW = 54;
  const nameW = narrow ? 0 : 144;
  const m = {
    l: narrow ? 8 : 26 + nameW,
    r: narrow ? scoreW : scoreW + (cellsW ? cellsW + cellsGap : 0),
    t: 42,
    b: 21,
  };
  const H = m.t + m.b + rows.length * rowH;
  const plotR = W - m.r;
  const sx = (mult: number) => {
    const l2 = Math.max(L0, Math.min(L1, Math.log2(Math.max(mult, 1e-4))));
    return m.l + 6 + ((l2 - L0) / (L1 - L0)) * (plotR - m.l - 12);
  };
  const ticks: [number, string][] = narrow
    ? [
        [0.125, "1/8×"],
        [0.25, "1/4×"],
        [1, "1×"],
        [4, "4×"],
        [16, "16×"],
      ]
    : [
        [0.125, "1/8×"],
        [0.25, "1/4×"],
        [0.5, "1/2×"],
        [1, "1×"],
        [2, "2×"],
        [4, "4×"],
        [8, "8×"],
        [16, "16×"],
      ];
  const scoreX = plotR + scoreW - 4;
  const cellX = (k: number) =>
    plotR + scoreW + cellsGap + k * (cellW + cellGap);

  const hovered = hoverIdx !== null ? rows[hoverIdx] : null;
  const hoverY = hoverIdx !== null ? m.t + hoverIdx * rowH + rowH / 2 : 0;

  return (
    <div className="viz ar-top" ref={ref}>
      <div className="ts-title">
        Compute savings per equivilent achieved game Elo 
      </div>
      <div className="ar-top-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Estimated training-compute advantage to achieve the same Elo across five RL tasks"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Column heads */}
          <text
            x={scoreX}
            y={m.t - 12}
            className="viz-axis ts-head ts-score-head"
            textAnchor="end"
          >
            Compute advantage
          </text>
          {!narrow && (
            <>
              <text
                x={cellX(1) - cellGap / 2}
                y={m.t - 26}
                className="viz-axis ts-head ts-cell-head"
                textAnchor="middle"
              >
                Polytopia
              </text>
              <line
                x1={cellX(0) + 2}
                x2={cellX(1) + cellW - 2}
                y1={m.t - 21}
                y2={m.t - 21}
                className="ts-span-rule"
              />
            </>
          )}
          {!narrow &&
            TRAINING_TASKS.map((id, k) => {
              const cx = cellX(k) + cellW / 2;
              return (
                <text
                  key={id}
                  x={cx}
                  y={m.t - 26}
                  className="viz-axis ts-head ts-cell-head"
                  textAnchor="middle"
                >
                  <tspan x={cx}>{TASK_HEAD[id][0]}</tspan>
                  <tspan x={cx} dy={14}>
                    {TASK_HEAD[id][1]}
                  </tspan>
                </text>
              );
            })}

          {/* Vertical log2 gridlines */}
          {ticks.map(([v, label]) => {
            const isRef = v === 1;
            return (
              <g key={label}>
                <line
                  x1={sx(v)}
                  x2={sx(v)}
                  y1={m.t}
                  y2={H - m.b}
                  className={isRef ? undefined : "viz-grid"}
                  stroke={isRef ? "#9b9b94" : undefined}
                  strokeWidth={isRef ? 1.25 : undefined}
                  strokeDasharray={isRef ? "4 3" : undefined}
                />
                <text
                  x={sx(v)}
                  y={H - m.b + 15}
                  className="viz-axis"
                  textAnchor="middle"
                  style={
                    isRef ? { fill: "var(--ink)", fontWeight: 650 } : undefined
                  }
                >
                  {label}
                </text>
              </g>
            );
          })}

          {/* Model rows */}
          {rows.map((r, i) => {
            const top = m.t + i * rowH;
            const y = top + (narrow ? rowH * 0.72 : rowH / 2);
            const col = markColor(r.model);
            const isHovered = hoverIdx === i;
            const dimmed = hoverIdx !== null && !isHovered;
            return (
              <g
                key={r.model}
                className="ts-row"
                opacity={dimmed ? 0.42 : 1}
                onMouseEnter={() => setHoverIdx(i)}
                onClick={() => setHoverIdx(isHovered ? null : i)}
              >
                <rect
                  x={0}
                  y={top}
                  width={W}
                  height={rowH}
                  fill={isHovered ? "rgba(47, 85, 196, 0.035)" : "transparent"}
                  rx={3}
                />
                {narrow ? (
                  <text
                    x={m.l}
                    y={y - 14}
                    className="viz-label"
                    style={{
                      paintOrder: "stroke",
                      stroke: "#fff",
                      strokeWidth: 3.5,
                      strokeLinejoin: "round",
                    }}
                  >
                    <tspan className="viz-axis">{i + 1}</tspan>
                    <tspan dx={6}>{r.model}</tspan>
                  </text>
                ) : (
                  <>
                    <text
                      x={16}
                      y={y}
                      className="viz-axis"
                      textAnchor="end"
                      dominantBaseline="middle"
                    >
                      {i + 1}
                    </text>
                    <text
                      x={26}
                      y={y}
                      className="viz-label"
                      dominantBaseline="middle"
                      style={{ fontWeight: 600 }}
                    >
                      {r.model}
                    </text>
                  </>
                )}
                <line
                  x1={sx(r.lo)}
                  x2={sx(r.hi)}
                  y1={y}
                  y2={y}
                  stroke={col}
                  strokeOpacity={0.34}
                  strokeWidth={5.2}
                  strokeLinecap="round"
                />
                <circle
                  cx={sx(r.multiplier)}
                  cy={y}
                  r={isHovered ? 6.5 : 5.5}
                  fill={col}
                  stroke="#fff"
                  strokeWidth={1.6}
                />
                <text
                  x={scoreX}
                  y={y}
                  className="viz-value ts-score"
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  {fmtMult(r.multiplier, true)}
                </text>
                {!narrow &&
                  TRAINING_TASKS.map((id, k) => {
                    const v = r.each[k];
                    return (
                      <g key={id}>
                        <rect
                          x={cellX(k)}
                          y={top + 4}
                          width={cellW}
                          height={rowH - 8}
                          rx={2.5}
                          fill={v === null ? "none" : cellFill(v)}
                        />
                        <text
                          x={cellX(k) + cellW / 2}
                          y={y}
                          className="viz-axis ts-cell-val"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {v === null ? "—" : fmtMult(v)}
                        </text>
                      </g>
                    );
                  })}
              </g>
            );
          })}
        </svg>

        {hovered && (
          <div
            className="viz-tip ar-top-tip"
            style={{
              left: narrow
                ? 8
                : Math.min(
                    Math.max(20, sx(hovered.multiplier) + 18),
                    Math.max(20, W - 290),
                  ),
              top: hoverIdx! < 4 ? hoverY + 18 : hoverY - 14,
              transform: hoverIdx! < 4 ? "none" : "translateY(-100%)",
            }}
            role="status"
          >
            <strong>{hovered.model}</strong>
            <span>
              Overall compute advantage:{" "}
              <b>{fmtMult(hovered.multiplier, true)}</b>{" "}
              <small>
                (±1 SE {fmtMult(hovered.lo, true)}–{fmtMult(hovered.hi, true)})
              </small>
            </span>
            <div className="ar-fs-tip-tasks">
              {TRAINING_TASKS.map((id, k) => {
                const v = hovered.each[k];
                return (
                  <div key={id}>
                    <span>
                      {SHORT_TASK[id]}{" "}
                      <small>({fmtRaw(id, hovered.model)})</small>
                    </span>
                    <b>{v === null ? "—" : fmtMult(v)}</b>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
