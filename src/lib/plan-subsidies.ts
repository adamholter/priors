import { planNote } from "@/data/plan-notes";
import type { PlanSubsidy, SubsidySeller } from "./model-availability";

/** Plans a new subscriber can no longer buy. */
export const isClosedPlan = (plan: string) => /\blegacy\b|existing subscribers/i.test(plan);

type Model = PlanSubsidy["models"][number];
export type Measured = Model & { multiple: number };
export const measured = (models: Model[]) => models.filter((m): m is Measured => m.multiple != null);
/** The models a plan's figure is the median of: measured, and not beaten by another model on the plan. */
export const counted = (models: Model[]) => measured(models).filter((m) => !m.beatenBy);
export const times = (m: number) => `${m >= 10 ? Math.round(m) : m.toFixed(1)}x`;

/** A model on the index /subsidies ranks with: its best effort's score and that effort's cost per task at API prices. */
export interface Standing {
  score: number;
  cost: number;
}
/** Why a model is left out of its plan's figure: `by` scores at least as high and costs no more per task, better on one, or is the newer version that replaces it. */
export interface Beaten {
  by: string;
  why: "scores higher for less" | "scores as high for less" | "scores higher for the same" | "replaces it";
}

/**
 * The models on one plan a subscriber has no reason to pick, each with the model that beats it: another model on the same plan
 * scores at least as high and costs no more per task at API prices, strictly better on one. Old models a plan still sells cheaply
 * would otherwise lift its figure with multiples nobody uses. The beater named is one better on both when there is one, the best
 * scorer among them. A model without a score or a cost can neither be beaten nor beat another.
 */
export function beatenOnPlan(ids: string[], standing: (id: string) => Standing | undefined): Map<string, Beaten> {
  const known = ids.flatMap((id) => {
      const s = standing(id);
      return s ? [{ id, ...s }] : [];
    }),
    out = new Map<string, Beaten>();
  for (const m of known) {
    const better = known.filter(
      (o) => o.id !== m.id && o.score >= m.score && o.cost <= m.cost && (o.score > m.score || o.cost < m.cost),
    );
    if (!better.length) continue;
    const both = better.filter((o) => o.score > m.score && o.cost < m.cost),
      by = (both.length ? both : better).sort((a, b) => b.score - a.score || a.cost - b.cost)[0];
    out.set(m.id, {
      by: by.id,
      why:
        by.score > m.score && by.cost < m.cost
          ? "scores higher for less"
          : by.score > m.score
            ? "scores higher for the same"
            : "scores as high for less",
    });
  }
  return out;
}

/** What a search found in one company: every plan when its name matched, else the plans and models that did. `deep` opens the row. */
export interface Hit {
  s: SubsidySeller;
  plans: PlanSubsidy[];
  models: Set<string> | null;
  deep: boolean;
}
/** Every word must appear in the company's name, a plan's name (or the tool it is spent in, such as Antigravity) or a model's name. Companies with nothing found are left out. */
export function searchSellers(sellers: SubsidySeller[], query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean),
    has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  return sellers
    .map((s): Hit => {
      if (!words.length || has(s.name)) return { s, plans: s.plans, models: null, deep: false };
      const models = new Set(s.plans.flatMap((p) => p.models.filter((m) => has(m.name)).map((m) => m.id))),
        plans = s.plans.filter(
          (p) => has(`${s.name} ${p.plan} ${planNote(p.plan)?.usedIn ?? ""}`) || p.models.some((m) => models.has(m.id)),
        );
      return { s, plans, models: models.size ? models : null, deep: true };
    })
    .filter((h) => h.plans.length);
}
