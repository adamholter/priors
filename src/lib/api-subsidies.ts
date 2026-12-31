import { planNote } from "@/data/plan-notes";
import { livePlanPromos } from "@/data/plan-resets";
import type { Snapshot } from "@/data/types";
import { toCsv, type Table } from "./api-top";
import { subsidySellers } from "./model-availability";
import { isClosedPlan } from "./plan-subsidies";
import { SITE_URL } from "./site-meta";

const round = (n: number) => +n.toPrecision(4);

export const SUBSIDY_HELP = {
  valuePerDollar:
    "Dollars of API use, at list prices, that one dollar of the plan buys when its limits are used in full. On a plan it is the median of the models that count.",
  notCounted:
    "Why a model is left out of its plan's median: another model on the plan is the better pick, or a newer version replaces it.",
  assumed: "Nobody has measured this one; it is worked out from a similar plan or model.",
  resets: "Days a lab refilled everyone's limits early. `banked` ones wait until the subscriber uses them.",
  format: "csv gives one row per plan and model.",
};

/** `/subsidies`: what `/subsidies` on the site shows, every company's plans with the API value of a dollar on each. */
export function subsidies(snapshot: Snapshot, query: URLSearchParams): Table {
  const bad = [...query.keys()].find((k) => k !== "format"),
    format = query.get("format") ?? "json";
  if (bad) return { error: `No parameter "${bad}". Use format.`, status: 400 };
  if (format !== "json" && format !== "csv") return { error: "format must be json or csv.", status: 400 };
  const companies = subsidySellers(snapshot).map((s) => ({
    id: s.id,
    name: s.name,
    defaultPlan: s.plans[0].plan,
    plans: s.plans.map((p) => {
      const note = planNote(p.plan);
      return {
        name: p.plan,
        ...(p.feeUsd != null && { feeUsd: p.feeUsd }),
        ...(p.median && { valuePerDollar: round(p.median) }),
        ...(isClosedPlan(p.plan) && { closed: true }),
        ...(note && { note: note.note }),
        models: p.models.map((m) => ({
          id: m.id,
          name: m.name,
          lab: m.lab,
          ...(m.multiple != null && { valuePerDollar: round(m.multiple) }),
          ...(m.multiple != null && m.beatenBy && { notCounted: `${m.beatenBy.name} ${m.beatenBy.why}` }),
          ...(m.assumed && { assumed: true }),
          ...(m.halfLimit && { note: "Counts the half of the weekly limit this model can use." }),
          ...(m.preliminary && { note: m.preliminary.short }),
        })),
      };
    }),
  }));
  return {
    body: {
      page: `${SITE_URL}/subsidies`,
      sources: [
        { name: "SemiAnalysis", url: "https://newsletter.semianalysis.com/p/anthropic-subscriptions-offer-5x" },
        { name: "Real API Pricing", url: "https://realapipricing.com" },
      ],
      fields: SUBSIDY_HELP,
      companies,
      /** Running now, and already in the figures above. */
      promotions: livePlanPromos(snapshot).map(({ labId, plan, promo: p }) => ({
        ...{ id: labId, plan, multiple: p.multiple, from: p.from, until: p.until },
        ...(p.scope && { scope: p.scope }),
        url: p.url,
      })),
      resets: (snapshot.planResets ?? []).map((r) => ({
        id: r.labId,
        plan: r.plan,
        source: r.url,
        // The time names a reset: a new one never renumbers the others.
        events: [...r.events]
          .sort((a, b) => b.at.localeCompare(a.at))
          .map(({ at, kind, scope, url }) => ({ id: at, kind, ...(scope && { scope }), ...(url && { url }) })),
      })),
    },
    csv: () =>
      toCsv([
        [
          ...["company", "plan", "monthly fee usd", "plan value per dollar", "closed"],
          ...["model", "model id", "lab", "value per dollar", "assumed", "not counted because"],
        ],
        ...companies.flatMap((c) =>
          c.plans.flatMap((p) =>
            p.models.map((m) => [
              ...[c.name, p.name, p.feeUsd, p.valuePerDollar, p.closed && "yes"],
              ...[m.name, m.id, m.lab, m.valuePerDollar, m.assumed && "yes", m.notCounted],
            ]),
          ),
        ),
      ]),
  };
}
