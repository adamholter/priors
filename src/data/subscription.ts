import { columnsOf, observationsOf } from "./columns";
import type { PlanPromo, Snapshot } from "./types";
import { livePlanPromos, promoOn } from "./plan-resets";
import { activeStudentOffers, type StudentOffer } from "./student-offers";

/** Subscription token price per model, scraped from Real API Pricing (`scripts/scrape/sources/realapipricing.ts`). */
export const SUBSCRIPTION_BENCHMARK = "subscription-token-price";

/** How cost per task is priced: at API list prices, or at what a subscriber to the lab's plan pays. */
export type CostBasis = "api" | "subscription";
export const COST_BASES: { id: CostBasis; name: string }[] = [
  { id: "subscription", name: "Subscription" },
  { id: "api", name: "API" },
];
/** Subscription pricing is the default; `costBasis` is only stored when someone picks API. Without plan data in the snapshot everything is API-priced. */
export const effectiveBasis = (basis: CostBasis | undefined, hasPrices = true): CostBasis =>
  hasPrices ? (basis ?? "subscription") : "api";
export const isCostBasis = (value: string): value is CostBasis => COST_BASES.some((b) => b.id === value);

/** Token shares of the workload a plan's allowance was converted with; they sum to 1. */
export interface TokenMix {
  cache: number;
  input: number;
  output: number;
  cacheWrite?: number;
}

/** A model's token mix measured from T3 Code usage over a rolling 7 days, on its busiest harness. */
export interface MeasuredTokenMix extends TokenMix {
  harness: string;
  tokens: number;
  start: string;
  end: string;
  /** "high" from 100B tokens in the window, "medium" from 1B. Less than that isn't published, and the assumed mix stands. */
  confidence: "high" | "medium";
  /** Other harnesses with enough usage to measure. */
  byHarness?: Record<string, TokenMix & { tokens: number }>;
}

/** A subsidy shown before there is enough data to stand behind it: every place that shows the figure says so. */
export interface PlanCaveat {
  /** "Preliminary" or "Tentative". */
  label: string;
  /** One line for hover cards, saying what it rests on and that more data is pending. */
  short: string;
  /** The longer account, for tooltips and the data notes. */
  note: string;
  /** Who the data came from, when someone shared it. */
  credit?: string;
  source?: string;
  samples?: number;
  /** Who the figure rests on, linked to what they published when public. `counted: false` is related evidence left out of the figure. */
  sources?: { by: string; url?: string; counted: boolean }[];
}

export interface SubscriptionDetails {
  plan: string;
  /** Set when the share of API price is known directly (a published plan allowance), instead of derived from `mix` and a list price. */
  ratio?: number;
  /** A model no plan sells yet, assumed to get this model's share of API price (`scripts/scrape/sources/subscription-overrides.ts`). */
  sameAs?: string;
  /** Measured only on a plan that is never a model's price unless picked (Devin Max): the model keeps whatever else prices it, and this row counts only when that plan is picked. */
  listOnly?: true;
  /** With `sameAs` on a shared pool: how much of it a list-price dollar of this model uses against one of that model's (3 = a third of its share). */
  poolRate?: number;
  /** Where a curated figure came from. */
  source?: string;
  feeUsd?: number;
  confidence: string;
  mix: TokenMix;
  dataDate?: string;
  /** The API list price (USD per 1M) the source converted this plan with, when it publishes one. */
  listPrice?: { cached: number; input: number; output: number };
  /** A free tier's row. `paid` is what the model costs without it: its paid plans, and the token price they priced it at. */
  free?: boolean;
  /** The free tier is rate-limited: it counts only when a visitor includes rate-limited tiers. */
  limited?: boolean;
  paid?: SubscriptionDetails & { value: number };
  /** `listPrice` is the lab's price only until this moment; Artificial Analysis already lists the price that follows. */
  listUntil?: string;
  /** This figure is early: see `PlanCaveat`. */
  preliminary?: PlanCaveat;
  /** `halfCap`: the plan lets this model use half its weekly limit; the price is on the shared limit, and the "own" reading doubles it. */
  plans: {
    plan: string;
    feeUsd?: number;
    usdPerMtok: number;
    confidence: string;
    preliminary?: PlanCaveat;
    halfCap?: boolean;
  }[];
  /** A curated share read two ways; the first is `ratio`. An index picks another with `planReading`. */
  readings?: PlanReading[];
}

/** One reading of a share of API price (Fable: the shared weekly limit, or only the Fable a plan can buy). */
export interface PlanReading {
  id: string;
  name: string;
  ratio: number;
  note: string;
}

export interface SubscriptionPrice {
  /** Subscription cost as a fraction of the API cost of the same tokens; 0 for a free tier. */
  ratio: number;
  /** The share to scale an Artificial Analysis cost by, when it priced that cost at another list price than the lab charges today. Either way the result is the tokens at the plan's price. */
  aaCostRatio?: number;
  plan: string;
  feeUsd?: number;
  confidence: string;
  /** The reading this share is, when the row has more than one. */
  reading?: string;
  /** The figure is early and pending more data. */
  preliminary?: PlanCaveat;
  /** A promotion the share already counts (Claude's 2x usage over the 2026 holidays). */
  promo?: PlanPromo;
}

type Prices = { input: number; output: number; cached?: number; cacheWrite?: number };
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** API price of one million tokens at the plan's workload. Unpublished cache prices follow the source's convention (cache read = 10% of input). */
export function blendedApiPrice(p: Prices, mix: TokenMix): number {
  const cached = p.cached ?? p.input * 0.1;
  return (
    mix.cache * cached +
    mix.input * p.input +
    (mix.cacheWrite ?? 0) * (p.cacheWrite ?? p.input * 1.25) +
    mix.output * p.output
  );
}

/**
 * Plans sold at different rates by time of day are measured once per rate, and each rate is its own plan option: GLM Coding's
 * off-peak, mixed and peak rows (Z.ai's peak is Monday to Friday 14:00-18:00 UTC+8, at twice the off-peak credits), MiMo Token
 * Plan's peak and off-peak rows (00:00-08:00 Beijing time is off-peak at 0.8x the credits) and Step Plan's peak and off-peak rows. GLM's
 * and MiMo's peak windows fall in the US night, so a model's default is usually an off-peak row (`./plan-defaults.ts` never picks a peak
 * or mixed one); the peak and mixed rows are options a visitor picks in the lab's plan list. Real API Pricing names them in Chinese (闲时
 * off-peak, 中间值 mixed, 忙时 peak; 新客 the new-subscriber price, 老客 the existing subscribers' price) or as Day and Night;
 * `planDisplayName` gives the names Priors shows, and links and saved pages that kept an old name still find the plan through `currentPlanName`.
 */
export type PeakKind = "off-peak" | "mixed" | "peak";
const YUAN_ROW = /^((?:GLM Coding|Step Plan) \S+) \((?:(新客|老客) )?¥(\d+)\)(?:,? (闲时|中间值|忙时))?$/;
const RATE: Record<string, PeakKind> = { 闲时: "off-peak", 中间值: "mixed", 忙时: "peak" };
const DAY_NIGHT_ROW = /^(.*) \((Day|Night\b[^)]*)\)$/;
/** The name Priors shows for a plan: "GLM Coding Pro ¥538 (off-peak)" for Real API Pricing's "GLM Coding Pro (新客 ¥538) 闲时", "Step Plan Pro ¥199 (peak)" for "Step Plan Pro (¥199) 忙时". */
export function planDisplayName(plan: string): string {
  const yuan = YUAN_ROW.exec(plan);
  if (yuan)
    return `${yuan[1]} ¥${yuan[3]}${yuan[2] === "老客" ? ", existing subscribers" : ""}${yuan[4] ? ` (${RATE[yuan[4]]})` : ""}`;
  const dn = DAY_NIGHT_ROW.exec(plan);
  if (dn && /^MiMo /.test(dn[1])) return `${dn[1]} (${dn[2] === "Day" ? "peak" : "off-peak"})`;
  return plan;
}
/** A plan option's time-of-day rate and the plan it belongs to; undefined for a plan sold at one rate. Reads old names too. */
export function peakKind(plan: string): { base: string; kind: PeakKind } | undefined {
  const m = /^(.*) \((off-peak|mixed|peak)\)$/.exec(planDisplayName(plan));
  return m ? { base: m[1], kind: m[2] as PeakKind } : undefined;
}
/** The off-peak option of the same plan, when `plan` is a peak or mixed one and the off-peak one was measured. */
export function offPeakOf<P extends { plan: string }>(plan: string, plans: readonly P[]): P | undefined {
  const k = peakKind(plan);
  if (!k || k.kind === "off-peak") return undefined;
  return plans.find((p) => {
    const q = peakKind(p.plan);
    return q?.base === k.base && q.kind === "off-peak";
  });
}

/**
 * A lab's official student offer is a plan option of its own, "Google AI Pro (Student)", listed beside the regular plan it discounts.
 * Picking it prices the models the offer covers at the student fee: the regular plan's share of API price times student fee over
 * regular fee, so a free offer is the free column. Models the offer leaves out (`StudentOffer.models`) keep the regular price. Never a
 * default, and nothing reads it unless a visitor picks it for that lab.
 */
export const STUDENT_SUFFIX = " (Student)";
export const studentPlanName = (plan: string) => `${plan}${STUDENT_SUFFIX}`;
/** The regular plan a student option discounts, or undefined for any other plan name. */
export const studentBase = (plan: string) =>
  plan.endsWith(STUDENT_SUFFIX) ? plan.slice(0, -STUDENT_SUFFIX.length) : undefined;
/** The open offer behind a lab's student option, on `today` (`YYYY-MM-DD`). */
export function studentOfferFor(labId: string | undefined, plan: string, today: string): StudentOffer | undefined {
  const base = studentBase(plan) ?? plan;
  return activeStudentOffers(today).find((o) => o.labId === labId && currentPlanName(o.plan) === currentPlanName(base));
}

/** OpenAI's estimated Codex messages per five hours on Plus, per model (`scripts/scrape/sources/codex-limits.ts`). */
export const CODEX_LIMITS_BENCHMARK = "codex-plus-messages";
/** The workload assumed when usage can't tell: Real API Pricing's standard convention. */
export const STANDARD_MIX: TokenMix = { cache: 0.97, input: 0.025, output: 0.005 };
export const T3_USAGE_BENCHMARK = "t3-usage-share";
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Each model's measured token mix (`scripts/scrape/sources/slopalytics.ts`). Models with too little T3 Code usage are absent. */
export function measuredTokenMixes(snapshot: Snapshot): Map<string, MeasuredTokenMix> {
  const variants = columnsOf(snapshot).modelOf,
    out = new Map<string, MeasuredTokenMix>();
  for (const o of observationsOf(snapshot, T3_USAGE_BENCHMARK)) {
    const mix = o.details?.tokenMix as MeasuredTokenMix | undefined;
    if (mix) out.set(variants.get(o.variantId) ?? o.variantId.split("@")[0], mix);
  }
  return out;
}

export const listPrices = (
  m: NonNullable<Snapshot["variants"][number]["sourceModel"]>["metadata"] | undefined,
): Prices | undefined =>
  m && positive(m.price1mInputTokens) && positive(m.price1mOutputTokens)
    ? {
        input: m.price1mInputTokens,
        output: m.price1mOutputTokens,
        cached: positive(m.cacheHitPrice) ? m.cacheHitPrice : undefined,
        cacheWrite: positive(m.cacheWritePrice) ? m.cacheWritePrice : undefined,
      }
    : undefined;

/** What one million of a model's tokens cost, at its measured mix when it has one and otherwise its plan's assumed mix. */
export interface TokenPrice {
  mix: TokenMix;
  measured?: MeasuredTokenMix;
  apiUsd: number;
  /** The same tokens at the fixed standard mix, to compare against. */
  standardUsd: number;
  /** What a subscriber pays for those tokens. Absent without a plan, or on a free tier. */
  subscription?: { usd: number; plan: string };
}

/** Undefined when no list price is known. Uses the same list price as the plan's share of API price. */
export function tokenPrice(
  snapshot: Snapshot,
  modelId: string,
  chosen: Record<string, string> = {},
): TokenPrice | undefined {
  const own = new Set(snapshot.variants.filter((v) => v.modelId === modelId).map((v) => v.id));
  const details = snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && own.has(o.variantId))
    ?.details as unknown as SubscriptionDetails | undefined;
  const prices =
    details?.listPrice ??
    snapshot.variants
      .filter((v) => own.has(v.id))
      .map((v) => listPrices(v.sourceModel?.metadata))
      .find(Boolean);
  if (!prices) return undefined;
  const measured = measuredTokenMixes(snapshot).get(modelId),
    mix = measured ?? details?.mix ?? STANDARD_MIX,
    apiUsd = blendedApiPrice(prices, mix);
  const plan = subscriptionPrices(snapshot, chosen).get(modelId);
  return {
    mix,
    ...(measured ? { measured } : {}),
    apiUsd,
    standardUsd: blendedApiPrice(prices, STANDARD_MIX),
    ...(positive(plan?.ratio) ? { subscription: { usd: plan.ratio * apiUsd, plan: plan.plan } } : {}),
  };
}

/** The plans a viewer can price each lab at (Advanced → Plan): every plan a model of that lab was measured on, by monthly fee. Labs with one plan are left out. `median`: the plans its models fall on with nothing picked, most models first. */
/** Plans a lab has renamed. Links, saved pages and browsers keep the name they were saved with, and older snapshots keep the old label. */
const FORMER_PLAN_NAMES: Record<string, string> = { "Claude Max 20x": "Claude Ultra" };
export const currentPlanName = (plan: string) => FORMER_PLAN_NAMES[plan] ?? planDisplayName(plan);

export function subscriptionPlanOptions(
  snapshot: Snapshot,
): {
  labId: string;
  plans: { plan: string; feeUsd?: number; models: number }[];
  median: { plan: string; models: number }[];
}[] {
  const lab = new Map(snapshot.models.map((m) => [m.id, m.labId])),
    variants = new Map(snapshot.variants.map((v) => [v.id, v.modelId]));
  const byLab = new Map<string, Map<string, { plan: string; feeUsd?: number; models: Set<string> }>>();
  for (const o of snapshot.observations) {
    if (o.benchmarkId !== SUBSCRIPTION_BENCHMARK) continue;
    const row = o.details as unknown as SubscriptionDetails | undefined,
      d = row?.free ? row.paid : row,
      modelId = variants.get(o.variantId) ?? o.variantId.split("@")[0],
      labId = lab.get(modelId);
    if (!labId || !d?.plans?.length || d.ratio != null || d.sameAs) continue;
    const plans = byLab.get(labId) ?? byLab.set(labId, new Map()).get(labId)!;
    for (const p of d.plans) {
      const name = planDisplayName(p.plan);
      (plans.get(name) ?? plans.set(name, { plan: name, feeUsd: p.feeUsd, models: new Set() }).get(name)!).models.add(
        modelId,
      );
    }
  }
  // Each open student offer is an option beside the plan it discounts, counting the models it covers.
  for (const offer of activeStudentOffers(snapshot.date)) {
    const plans = byLab.get(offer.labId),
      regular =
        plans?.get(offer.plan) ??
        [...(plans?.values() ?? [])].find((p) => currentPlanName(p.plan) === currentPlanName(offer.plan));
    if (!plans || !regular) continue;
    const covered = [...regular.models].filter((id) => !offer.models || offer.models.includes(id));
    if (covered.length)
      plans.set(studentPlanName(regular.plan), {
        plan: studentPlanName(regular.plan),
        feeUsd: offer.studentFeeUsd,
        models: new Set(covered),
      });
  }
  const medians = [...subscriptionPrices(snapshot)];
  return [...byLab]
    .map(([labId, plans]) => {
      const median = new Map<string, number>();
      for (const [id, p] of medians) {
        const name = p.plan && planDisplayName(p.plan);
        if (lab.get(id) === labId && name && plans.has(name)) median.set(name, (median.get(name) ?? 0) + 1);
      }
      return {
        labId,
        plans: [...plans.values()]
          .map((p) => ({ plan: p.plan, feeUsd: p.feeUsd, models: p.models.size }))
          .sort((a, b) => (a.feeUsd ?? 0) - (b.feeUsd ?? 0) || a.plan.localeCompare(b.plan)),
        median: [...median]
          .map(([plan, models]) => ({ plan, models }))
          .sort((a, b) => b.models - a.models || a.plan.localeCompare(b.plan)),
      };
    })
    .filter((l) => l.plans.length > 1)
    .sort(
      (a, b) =>
        Math.max(...b.plans.map((p) => p.models)) - Math.max(...a.plans.map((p) => p.models)) ||
        a.labId.localeCompare(b.labId),
    );
}

/**
 * Share of API cost a subscriber pays, per model. A plan debits its allowance in proportion to API
 * list prices, so the same share applies to a measured cost per task at any reasoning effort.
 * List prices are the ones the source converted the plan with, falling back to Artificial Analysis
 * for models it has not priced yet. Models without a first-party plan are absent.
 * Each model is priced at its default plan (the snapshot's row: its best common plan, `./plan-defaults.ts`) unless `chosen` names a plan for its lab (lab id → plan name)
 * that the model was measured on; a model without that plan keeps its median one.
 * The share is worked out at the mix the plan's token price was converted with, never a measured one: an allowance
 * spent at list prices gives the same share at any mix, and mixing the two would change the share for no reason.
 * Only comparing two different models' prices depends on the mix, so that (below) uses measured mixes.
 */
export function subscriptionPrices(
  snapshot: Snapshot,
  picks: Record<string, string> = {},
  {
    free = true,
    reading,
  }: {
    /** `false`: a model free today is priced on its paid plans, or left to API price with none. `true` counts generous free tiers; `"limited"` rate-limited ones too. */ free?:
      boolean | "limited";
    /** The reading to use where a row has several (`PlanReading.id`); unset or unknown is each row's first. */ reading?: string;
  } = {},
): Map<string, SubscriptionPrice> {
  const labOf = Object.keys(picks).length ? new Map(snapshot.models.map((m) => [m.id, m.labId])) : undefined;
  // A student option is priced as the plan it discounts, then scaled for the models its offer covers (below).
  const chosen = Object.fromEntries(Object.entries(picks).map(([lab, plan]) => [lab, studentBase(plan) ?? plan]));
  const out = new Map<string, SubscriptionPrice>();
  const mixes = new Map<string, TokenMix>();
  const variants = columnsOf(snapshot).modelOf;
  const aaPrices = new Map<string, Prices>();
  for (const v of snapshot.variants) {
    const m = v.sourceModel?.metadata;
    const prices = aaPrices.has(v.modelId) ? undefined : listPrices(m);
    if (prices) aaPrices.set(v.modelId, prices);
  }
  const assumed: [string, SubscriptionDetails][] = [];
  for (const o of observationsOf(snapshot, SUBSCRIPTION_BENCHMARK)) {
    const row = o.details as unknown as SubscriptionDetails | undefined;
    const modelId = variants.get(o.variantId) ?? o.variantId.split("@")[0];
    const picked = row?.free && labOf ? chosen[labOf.get(modelId) ?? ""] : undefined;
    // A plan named for this model's lab beats its free tier: that is the question being asked.
    const usePaid =
      !!row?.free &&
      (!free ||
        (!!row.limited && free !== "limited") ||
        (picked !== undefined && !!row.paid?.plans?.some((p) => currentPlanName(p.plan) === currentPlanName(picked))));
    if (usePaid && !row.paid) continue;
    const d = usePaid ? row.paid : row,
      rowValue = usePaid ? row.paid!.value : o.value;
    const wanted = labOf ? chosen[labOf.get(modelId) ?? ""] : undefined;
    if (
      d?.listOnly &&
      !(wanted !== undefined && d.plans?.some((p) => currentPlanName(p.plan) === currentPlanName(wanted)))
    )
      continue;
    if (d?.sameAs) assumed.push([modelId, d]);
    // A curated ratio is taken as is; 0 is a free tier.
    if (typeof d?.ratio === "number" && Number.isFinite(d.ratio) && d.ratio >= 0) {
      const r = d.readings?.length ? (d.readings.find((x) => x.id === reading) ?? d.readings[0]) : undefined;
      out.set(modelId, {
        ratio: r && positive(r.ratio) ? r.ratio : d.ratio,
        plan: d.plan,
        feeUsd: d.feeUsd,
        confidence: d.confidence,
        ...(r ? { reading: r.id } : {}),
        ...(d.preliminary ? { preliminary: d.preliminary } : {}),
      });
      continue;
    }
    const want = labOf && chosen[labOf.get(modelId) ?? ""],
      pick =
        want !== undefined
          ? d?.plans?.find((p) => currentPlanName(p.plan) === currentPlanName(want) && positive(p.usdPerMtok))
          : undefined;
    // A half-capped plan (Fable 5 and 5.1 on Claude Max) is priced on the shared limit; the "own" reading counts only the half the model can use.
    const capped = (pick ?? d?.plans?.find((p) => currentPlanName(p.plan) === currentPlanName(d.plan)))?.halfCap;
    const value = (pick?.usdPerMtok ?? rowValue) * (capped && reading === "own" ? OWN_HALF : 1);
    const read = capped ? { reading: reading === "own" ? "own" : "shared" } : {};
    if (!positive(value)) continue;
    const prices = d?.listPrice ?? aaPrices.get(modelId);
    if (!d?.mix || !prices) continue;
    const api = blendedApiPrice(prices, d.mix);
    const aaList = d.listUntil ? aaPrices.get(modelId) : undefined,
      aaCost = aaList ? { aaCostRatio: value / blendedApiPrice(aaList, d.mix) } : {};
    if (positive(api)) {
      out.set(
        modelId,
        pick
          ? {
              ratio: value / api,
              ...aaCost,
              ...read,
              plan: planDisplayName(pick.plan),
              feeUsd: pick.feeUsd,
              confidence: pick.confidence,
              ...(pick.preliminary ? { preliminary: pick.preliminary } : {}),
            }
          : {
              ratio: value / api,
              ...aaCost,
              ...read,
              plan: planDisplayName(d.plan),
              feeUsd: d.feeUsd,
              confidence: d.confidence,
              ...(d.preliminary ? { preliminary: d.preliminary } : {}),
            },
      );
      mixes.set(modelId, d.mix);
    }
  }
  // A model assumed to match another's subsidy pays that model's share, whatever its own list price (a free tier is not a plan's subsidy).
  // Its label follows the plan the other model is priced at ("Google AI Pro (assumed same as Argon)").
  // The share at the other model's full list price: a temporary API discount on that model is not a subsidy this one gets.
  for (const [modelId, d] of assumed) {
    // Sold only on some plans (Carbon: Ultra): the other model's share on the plan a visitor picked when it is one of them, else on this row's own plan.
    if (d.plans?.length) {
      const want = labOf && chosen[labOf.get(modelId) ?? ""],
        own = d.plan.replace(/ \(assumed same as .*\)$/, "");
      const p =
        (want !== undefined ? d.plans.find((x) => currentPlanName(x.plan) === currentPlanName(want)) : undefined) ??
        d.plans.find((x) => x.plan === own);
      const prices = d.listPrice ?? aaPrices.get(d.sameAs!),
        api = p && prices && d.mix ? blendedApiPrice(prices, d.mix) : 0;
      if (p && positive(p.usdPerMtok) && positive(api))
        out.set(modelId, {
          ratio: (p.usdPerMtok / api) * (d.poolRate ?? 1),
          plan: d.plan.replace(/^.*?(?= \(assumed same as )/, p.plan),
          feeUsd: p.feeUsd,
          confidence: p.plan === own ? d.confidence : (p.confidence ?? d.confidence),
          ...(d.preliminary ? { preliminary: d.preliminary } : {}),
        });
      continue;
    }
    const from = out.get(d.sameAs!);
    if (positive(from?.ratio))
      out.set(modelId, {
        ratio: from.aaCostRatio ?? from.ratio,
        plan: d.plan.replace(/^.*?(?= \(assumed same as )/, from.plan),
        feeUsd: from.feeUsd,
        confidence: d.confidence,
        ...(d.preliminary ? { preliminary: d.preliminary } : {}),
      });
  }
  // A picked student option: the models its offer covers, priced on the plan it discounts, pay the student fee instead.
  for (const [lab, plan] of Object.entries(picks)) {
    const base = studentBase(plan),
      offer = base !== undefined ? studentOfferFor(lab, plan, snapshot.date) : undefined;
    if (!offer) continue;
    const k = offer.studentFeeUsd / offer.regularFeeUsd;
    for (const [id, p] of out) {
      if (labOf?.get(id) !== lab || !(p.ratio > 0) || (offer.models && !offer.models.includes(id))) continue;
      const own = currentPlanName(p.plan.replace(/ \(assumed same as .*\)$/, ""));
      if (own !== currentPlanName(base!)) continue;
      out.set(id, {
        ...p,
        ratio: p.ratio * k,
        ...(p.aaCostRatio != null ? { aaCostRatio: p.aaCostRatio * k } : {}),
        plan: p.plan.replace(own, studentPlanName(own)),
        feeUsd: offer.studentFeeUsd,
      });
    }
  }
  // An OpenAI model Codex lists with no plan data yet pays the median share of API price of the OpenAI models measured.
  // `scripts/verify/subsidy-backtest.ts` hides known rows to compare ways of doing this: pricing from Codex's message
  // limits scored worst on OpenAI's rows, and on other labs a new model's error is about the same whichever sibling rule is used.
  // Real plan data replaces it once the model has some.
  const listed = new Set<string>();
  for (const o of observationsOf(snapshot, CODEX_LIMITS_BENCHMARK))
    if (positive(o.value)) listed.add(variants.get(o.variantId) ?? o.variantId.split("@")[0]);
  const measured = [...listed].filter((id) => out.has(id));
  // It needs an API cost to scale: a list price, or a cost per task (a lab's launch figure, before Artificial Analysis lists the model).
  const costed = new Set(
    observationsOf(snapshot, "aa-cost-per-task-index").map(
      (o) => variants.get(o.variantId) ?? o.variantId.split("@")[0],
    ),
  );
  for (const modelId of listed) {
    if (out.has(modelId) || !(aaPrices.has(modelId) || costed.has(modelId)) || !measured.length) continue;
    const ratio = median(measured.map((id) => out.get(id)!.ratio));
    const nearest = measured.reduce((a, b) =>
      Math.abs(out.get(b)!.ratio - ratio) < Math.abs(out.get(a)!.ratio - ratio) ? b : a,
    );
    out.set(modelId, {
      ...out.get(nearest)!,
      ratio,
      confidence: `estimated from the median share of ${measured.join(", ")}`,
      preliminary: undefined,
      aaCostRatio: undefined,
    });
  }
  // A promotion running now makes the lab's own plans go further, until its stated end.
  const promos = livePlanPromos(snapshot);
  if (promos.length) {
    const lab = labOf ?? new Map(snapshot.models.map((m) => [m.id, m.labId]));
    for (const [id, p] of out) {
      const promo = p.ratio > 0 ? promoOn(promos, lab.get(id), p.plan) : undefined;
      if (promo)
        out.set(id, {
          ...p,
          ratio: p.ratio / promo.multiple,
          ...(p.aaCostRatio != null ? { aaCostRatio: p.aaCostRatio / promo.multiple } : {}),
          promo,
        });
    }
  }
  return out;
}

/** What the "own" reading multiplies a half-capped plan's price by: the model may use half of the weekly limit. */
const OWN_HALF = 2;
const halfReadings = (ratio: number): PlanReading[] => [
  {
    id: "shared",
    name: "Shared limit",
    ratio,
    note: "Counts what Fable takes from the weekly limit it shares with other Claude models. Fable stops at half the limit.",
  },
  {
    id: "own",
    name: "Fable only",
    ratio: ratio * OWN_HALF,
    note: "Only the Fable a plan can buy, priced as if the half of the weekly limit it cannot use went unused.",
  },
];

/** Models whose plan rate has more than one reading, with the readings (the first is the default): curated rows first, then half-capped plan rows. Empty while the snapshot has none. */
export function planReadings(snapshot: Snapshot): { modelId: string; name: string; readings: PlanReading[] }[] {
  const variants = columnsOf(snapshot).modelOf,
    names = new Map(snapshot.models.map((m) => [m.id, m.name])),
    out = new Map<string, PlanReading[]>(),
    capped = new Set<string>();
  for (const o of observationsOf(snapshot, SUBSCRIPTION_BENCHMARK)) {
    const d = o.details as unknown as SubscriptionDetails | undefined,
      modelId = variants.get(o.variantId) ?? o.variantId.split("@")[0];
    if (d?.readings && d.readings.length > 1) out.set(modelId, d.readings);
    else if (d?.plans?.some((p) => p.halfCap)) capped.add(modelId);
  }
  if (capped.size) {
    const prices = subscriptionPrices(snapshot);
    for (const id of capped) {
      const p = prices.get(id);
      if (p?.reading) out.set(id, halfReadings(p.ratio));
    }
  }
  return [...out].map(([modelId, readings]) => ({ modelId, name: names.get(modelId) ?? modelId, readings }));
}

/** The plan-rate toggle's props, or undefined when no model has a second reading. Readings share ids across models, so one choice covers them all. */
export function planReadingSettings(
  snapshot: Snapshot,
  value: string | undefined,
  onChange: (reading: string | undefined) => void,
) {
  const models = planReadings(snapshot);
  if (!models.length) return undefined;
  const options = models[0].readings,
    current = options.find((r) => r.id === value) ?? options[0];
  return {
    models,
    options,
    value: current.id,
    onChange: (id: string) => onChange(id === options[0].id ? undefined : id),
  };
}
