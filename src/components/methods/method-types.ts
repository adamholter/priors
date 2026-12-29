/** What the methodology pages draw, computed on the server from today's snapshot (`method-data.ts`). Client-safe: types only. */
import type { StepRow } from "./ScoringFigures";
import type { FigCurve, FigPoint } from "./figure-math";
import type { QualityFactorId } from "@/onboarding/quality";

export interface TopRow {
  name: string;
  score: number;
  range?: [number, number];
}
export interface AveragePart {
  name: string;
  share: number;
  value: number;
  estimated: boolean;
}
export interface EciRow {
  name: string;
  score: number;
  range: [number, number];
  other?: number;
}

/** One model worked through under all three methods, each at that method's best effort for it. */
export interface Traced {
  id: string;
  name: string;
  labId: string;
  color: string;
  average: { label: string; score: number; rank: number; parts?: AveragePart[] };
  irt: {
    label: string;
    score: number;
    rank: number;
    range: [number, number];
    ability: number;
    steps: StepRow[];
    average?: number;
  };
  eci: { label: string; score: number; rank: number; range: [number, number]; theta: number; other?: number };
}

export interface ScoringData {
  date: string;
  topN: number;
  figures: boolean;
  table: { average: TopRow[]; irt: TopRow[]; eci: TopRow[] };
  /** Every model in any method's top 10, in weighted average order. */
  models: Traced[];
  leader: Traced;
  star: Traced;
  irtCount: number;
  irtCurves: FigCurve[];
  eciCurves: FigCurve[];
  picked: string[];
  irtPoints: FigPoint[][];
  eciPoints: FigPoint[][];
  irtX: [number, number];
  irtTop: number;
  eciX: [number, number];
  eciTop: number;
  eciRows: EciRow[];
  far?: { name: string; difficulty: number };
  epoch?: { id: string; name: string };
  irtAll: FigPoint[];
  eciAll: FigPoint[];
  line: { scale: number; shift: number };
  ceiling: number;
  /** The IRT leader as ECI-style sees it: the worked sum under "Why one stops at 100". */
  starEci?: { theta: number; score: number };
  open: { irt: string; eci: string };
}

export interface Part {
  id: QualityFactorId;
  name: string;
  ask: string;
  how: string;
  weight: number;
}
export interface BenchFactor {
  id: QualityFactorId;
  score: number;
  points: number;
  summary: string;
  detail: string;
  /** The benchmark's own input to the part's rule, where it has one. */ x?: number;
}
export interface Bench {
  id: string;
  name: string;
  score: number;
  base: number;
  factors: BenchFactor[];
  adjustments: { label: string; points: number }[];
  models: number;
  uses: number;
  top?: { model: string; value: string };
  testSet: "private" | "partial" | "public" | "unknown";
  refreshed: boolean;
  /** One score per model on a 0 to 100 scale, where the unit has one: the headroom picture. */
  scores?: number[];
}
export interface RuleData {
  recency: number[];
  size: number[];
  breadth: number[];
  efforts: number[];
  frontier: number[];
  objectivity: number[];
  testSet: { private: number; partial: number; public: number; unknown: number };
  /** A benchmark near its ceiling and one with room left, for the headroom picture. */
  headroom: { full?: Bench; open?: Bench };
}
export interface CostExample {
  id: string;
  name: string;
  labId: string;
  color: string;
  api: number;
  ratio: number;
  plan: string;
  fee?: number;
  free: boolean;
  paid?: { plan: string; ratio: number; fee?: number };
}
export interface SpeedExample {
  id: string;
  name: string;
  labId: string;
  color: string;
  tokens: number;
  speed: number;
  seconds: number;
}
export interface Tier {
  model: string;
  tier: string;
  speed: number;
  price: number;
  source: string;
}

export interface BenchData {
  date: string;
  parts: Part[];
  preferred: string[];
  epoch: string[];
  adjust: { preferred: number; epochVerified: number; superseded: number; staleFrontier: number };
  frontierDate: string;
  recommendedName: string;
  useLift: number;
  starLift: number;
  hasUses: boolean;
  total: number;
  /** The benchmarks to try, best recommended first. */
  list: Bench[];
  rules: RuleData;
  cost: CostExample[];
  speed: SpeedExample[];
  tiers: Tier[];
}
