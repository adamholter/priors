import type { PlanMeasurement } from "./semianalysis-plans";

/**
 * Grok 5 on X Ultra, from the plan's own weekly usage meter: a known batch of Grok 5 calls priced at list, over the share of the week it used.
 * A timer on adams-linux (`grok-plan-meter`, docs/data.md) repeats it when the account is quiet and writes the result to the `plan-meter` branch,
 * which is read here on every scrape. X Ultra only: the other X plans were measured apart and don't follow xAI's stated multiples of each other.
 * A SemiAnalysis figure for the same plan and model (`semianalysis-plans.ts`) replaces this one.
 */
export const GROK_METER_URL = "https://raw.githubusercontent.com/adamholter/priors/plan-meter/grok-5-x-ultra.json";
const FEE = 200,
  WEEKS_A_MONTH = 52 / 12;

export interface GrokMeter {
  /** Dollars of Grok 5 at list price that a whole week's limit buys, as the meter read at the time. */
  weekAtList: number;
  /** How far xAI's promotion stretched the limit during the run: 2 over the 2026 holidays, 1 at normal limits. The plan figure leaves it out; `PLAN_PROMOS` adds it while it runs. */
  limitMultiple: 1 | 2;
  measured: string;
  /** Nothing else used the account during the run, and its batches agree. */
  clean: boolean;
}

/** January 1, 2027: one controlled batch ($3.83) and about $3 of other turns, over 0.314% of the week. */
export const FIRST_GROK_METER: GrokMeter = {
  weekAtList: 2100,
  limitMultiple: 2,
  measured: "2027-01-01",
  clean: false,
};
const normalWeek = (m: GrokMeter) => m.weekAtList / m.limitMultiple;

/** The published result, or nothing when it isn't one: a figure three times off the first is a broken run, not news. */
export function parseGrokMeter(json: unknown): GrokMeter | undefined {
  const m = json as Partial<GrokMeter> | null;
  if (!m || typeof m.weekAtList !== "number" || (m.limitMultiple !== 1 && m.limitMultiple !== 2)) return undefined;
  if (typeof m.measured !== "string" || !/^\d{4}-\d\d-\d\d$/.test(m.measured)) return undefined;
  const { weekAtList, limitMultiple, measured } = m,
    out: GrokMeter = { weekAtList, limitMultiple, measured, clean: m.clean === true },
    off = normalWeek(out) / normalWeek(FIRST_GROK_METER);
  return off > 1 / 3 && off < 3 ? out : undefined;
}

/** The plan at normal limits. It stays "Preliminary" until a clean run at normal limits, since halving a doubled week is an assumption. */
export function grokUltra(m: GrokMeter): PlanMeasurement {
  const week = normalWeek(m),
    usd = `$${(Math.round(week / 10) * 10).toLocaleString("en-US")}`;
  return {
    id: "xai_x_ultra::grok-5",
    plan: "X Ultra",
    feeUsd: FEE,
    vendor: "SpaceXAI",
    model: "grok-5",
    display: "Grok 5",
    workload: "standard",
    list: { input: 2, cached: 0.2, output: 6 },
    multiple: (week * WEEKS_A_MONTH) / FEE,
    confidence: "medium",
    by: "the plan's usage meter",
    ...(m.clean && m.limitMultiple === 1
      ? {}
      : {
          preliminary: {
            label: "Preliminary",
            short: `${m.clean ? "Measured" : "One short measurement"} on one X Ultra account${m.limitMultiple === 2 ? " while limits were doubled, then halved" : ""}.`,
            note: `About ${usd} of Grok 5 a week at list price ($2 input, $0.20 cached, $6 output) at normal limits. xAI says limits are higher during the Grok 5 beta, so this may change.`,
          },
        }),
    source: "https://docs.grok.com/build/agents-window/models-and-pricing",
    checked: m.measured,
  };
}
