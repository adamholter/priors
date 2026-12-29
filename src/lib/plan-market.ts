import type { SubsidySeller } from "./model-availability";
import { counted, isClosedPlan } from "./plan-subsidies";

/** One plan on sale: its fee and the figure its row shows on /subsidies. `first` is the plan the company's row stands for; `lab` colors it (none: neutral). */
/** `score`: the best default-index score among the models counted in its figure (absent when none is ranked). */
export interface MarketPoint {
  id: string;
  seller: string;
  plan: string;
  fee: number;
  multiple: number;
  models: number;
  lab: string | null;
  first: boolean;
  score?: number;
}
export const pointId = (seller: string, plan: string) => `${seller}|${plan}`;

/** The lab whose plans these are: the seller itself when it is a lab, else the one lab all its models come from. A reseller of several labs has none. */
function ownLab(s: SubsidySeller, labIds: Set<string>): string | null {
  if (labIds.has(s.id)) return s.id;
  const labs = new Set(s.plans.flatMap((p) => p.models.map((m) => m.lab)));
  return labs.size === 1 ? [...labs][0] : null;
}

const best = (v: number[]) => (v.length ? { score: Math.max(...v) } : {});
/** Every plan a new subscriber can buy that has a fee and a figure, in the page's order. */
export function marketPoints(
  sellers: SubsidySeller[],
  labIds: Set<string>,
  scores: Record<string, number> = {},
): MarketPoint[] {
  return sellers.flatMap((s) => {
    const lab = ownLab(s, labIds),
      row = s.plans.find((p) => p.median > 0);
    return s.plans
      .filter((p) => p.median > 0 && p.feeUsd != null && !isClosedPlan(p.plan))
      .map((p) => ({
        id: pointId(s.id, p.plan),
        seller: s.id,
        plan: p.plan,
        fee: p.feeUsd!,
        multiple: p.median,
        models: counted(p.models).length,
        lab,
        first: p === row,
        ...best(counted(p.models).flatMap((m) => scores[m.id] ?? [])),
      }));
  });
}

/** Tiers of one offer: a company's plans whose names open with the same word and close with the same note ("MiniMax ... (Global)"), so a line never joins a token plan to a coding plan. */
const family = (p: MarketPoint) =>
  `${p.seller}|${p.plan.split(/\s+/)[0]}|${(p.plan.match(/\(([^)]*)\)\s*$/)?.[1] ?? "").replace(/[\d¥$.,]+/g, "")}`;
/** A plan priced nothing like its siblings (a quarter of their median figure, or four times it) is another kind of offer, not a tier. */
const TIER_SPREAD = 4;
/** One line per offer with two tiers or more, joining its points in price order. */
export function marketLines(points: MarketPoint[]): { id: string; lab: string | null; marks: string[] }[] {
  const by = new Map<string, MarketPoint[]>();
  for (const p of points) (by.get(family(p)) ?? by.set(family(p), []).get(family(p))!).push(p);
  return [...by]
    .map(([id, v]) => {
      const mid = [...v].sort((a, b) => a.multiple - b.multiple)[v.length >> 1].multiple;
      return [id, v.filter((p) => p.multiple > mid / TIER_SPREAD && p.multiple < mid * TIER_SPREAD)] as const;
    })
    .filter(([, v]) => v.length > 1)
    .map(([id, v]) => ({
      id,
      lab: v[0].lab,
      marks: [...v].sort((a, b) => a.fee - b.fee || a.multiple - b.multiple).map((p) => p.id),
    }));
}
