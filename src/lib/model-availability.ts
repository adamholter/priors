import { columnsOf, observationsOf } from "@/data/columns";
import { PLAN_LISTINGS_ID } from "@/data/plan-defaults";
import { modelProviders, type ModelProviders } from "@/data/providers";
import { peakKind, studentBase, type PlanCaveat } from "@/data/subscription";
import type { Snapshot } from "@/data/types";
import { computeIndex, defaultConfig, PAGE_VIEW, selectVariants } from "@/engine";
import { modelLine } from "@/engine/superseded";
import { planPrices, soldAs, type PlanPriceModel, type PlanPrices } from "./plan-prices";
import { beatenOnPlan, counted, isClosedPlan as closed, type Beaten, type Standing } from "./plan-subsidies";

/** One subscription that sells a model. `ratio` is the share of API price its subscribers pay, absent when no one has measured it. */
export interface PlanOffer {
  plan: string;
  feeUsd?: number;
  ratio?: number;
  free?: true;
  assumed?: true;
  halfLimit?: true;
  preliminary?: PlanCaveat;
}
export interface ModelAvailability extends ModelProviders {
  plans: PlanOffer[];
}
/** A company selling plans. `plans[0]` is its default: a current plan selling its best-ranked models, then the one most models are priced on. */
export interface SubsidySeller {
  id: string;
  name: string;
  plans: PlanSubsidy[];
}
/**
 * `multiple` is absent for a model the plan sells but no one has measured. `beatenBy`: a newer version replaces it, or another model on the plan
 * scores at least as high for no more per task (`beatenOnPlan`), so this one is listed but left out of `median`, the median over the plan's other measured models.
 */
export interface PlanSubsidy {
  plan: string;
  feeUsd?: number;
  median: number;
  models: {
    id: string;
    name: string;
    lab: string;
    multiple?: number;
    assumed?: true;
    halfLimit?: true;
    preliminary?: PlanCaveat;
    beatenBy?: Omit<Beaten, "by"> & { name: string };
  }[];
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Peak-hour and blended rows repeat a plan at other rates, and a student price repeats it at another fee. */
const listed = (plan: string) => !studentBase(plan) && !["peak", "mixed"].includes(peakKind(plan)?.kind ?? "");

/** The plans that sell a model, cheapest first. A free tier leads. */
export function plansOf(m: PlanPriceModel): PlanOffer[] {
  // Each plan carries its own confidence: Devin Max measured on GPT-6.2 Sol is not assumed because Sol's ChatGPT price is.
  const assumedIf = (c?: string) => (/^(assumed|estimated)/.test(c ?? "") ? { assumed: true as const } : {}),
    assumed = assumedIf(m.confidence);
  const paid = new Map(
    Object.entries(m.plans ?? {}).map(([plan, p]) => [
      plan,
      {
        plan,
        ...(p.feeUsd != null ? { feeUsd: p.feeUsd } : {}),
        ratio: p.listRatio ?? p.ratio,
        ...(p.halfLimit ? { halfLimit: true as const } : {}),
        ...(p.preliminary ? { preliminary: p.preliminary } : {}),
        ...(p.confidence !== undefined ? assumedIf(p.confidence) : assumed),
      },
    ]),
  );
  const own = m.free ? m.paid : m,
    name = own && soldAs(own.plan);
  if (own && name && !paid.has(name) && own.ratio > 0)
    paid.set(name, {
      plan: name,
      ...(own.feeUsd != null ? { feeUsd: own.feeUsd } : {}),
      ratio: own.listRatio ?? own.ratio,
      ...(own.preliminary ? { preliminary: own.preliminary } : {}),
      ...assumed,
    });
  const rows = sortOffers([...paid.values()].filter((p) => listed(p.plan) && p.ratio > 0));
  return m.free
    ? [{ plan: soldAs(m.plan), ratio: 0, free: true, ...(m.feeUsd != null ? { feeUsd: m.feeUsd } : {}) }, ...rows]
    : rows;
}
const sortOffers = <T extends PlanOffer>(rows: T[]) =>
  rows.sort((a, b) => (a.feeUsd ?? Infinity) - (b.feeUsd ?? Infinity) || a.plan.localeCompare(b.plan));

const cache = new WeakMap<Snapshot, { prices: PlanPrices; offers: Map<string, PlanOffer[]> }>();
/**
 * Every model's plans: the measured and assumed figures, plus plans a seller lists for a model with no figure yet. Fable is counted on the half of the
 * weekly limit it may use, as SemiAnalysis publishes it: what the plan can buy. Cost charts price it on the shared limit by default.
 */
function plansData(snapshot: Snapshot) {
  let data = cache.get(snapshot);
  if (data) return data;
  const prices = planPrices(snapshot, "own"),
    offers = new Map(prices.models.map((m) => [m.id, plansOf(m)])),
    fees = new Map<string, number>(),
    modelOf = columnsOf(snapshot).modelOf;
  for (const list of offers.values()) for (const p of list) if (p.feeUsd != null && !p.free) fees.set(p.plan, p.feeUsd);
  for (const o of observationsOf(snapshot, PLAN_LISTINGS_ID)) {
    const id = modelOf.get(o.variantId) ?? o.variantId.split("@")[0],
      own = offers.get(id) ?? [],
      have = new Set(own.map((p) => p.plan));
    const extra = ((o.details?.plans ?? []) as { plan: string; feeUsd?: number }[])
      .filter((p) => !have.has(p.plan))
      .map(({ plan, feeUsd }): PlanOffer => {
        const fee = feeUsd ?? fees.get(plan);
        return { plan, ...(fee != null ? { feeUsd: fee } : {}) };
      });
    if (extra.length) offers.set(id, sortOffers([...own, ...extra]));
  }
  cache.set(snapshot, (data = { prices, offers }));
  return data;
}

/** Where a model can be used: the API providers serving it and the subscriptions selling it. Undefined when nothing is known. */
export function modelAvailability(snapshot: Snapshot, modelId: string): ModelAvailability | undefined {
  const plans = plansData(snapshot).offers.get(modelId) ?? [],
    providers = modelProviders(snapshot, modelId);
  return plans.length || providers.providers.length ? { ...providers, plans } : undefined;
}

const standingsCache = new WeakMap<Snapshot, Map<string, { place: number; score: number; cost?: number }>>();
/** Each model's best effort on the default index: its place, its score and its cost per task at API prices (absent when unmeasured). Every model counts, old ones too. */
/** Each model's best score on the default index, for the /subsidies chart's Intelligence axis. */
export function modelScores(snapshot: Snapshot): Record<string, number> {
  return Object.fromEntries([...standings(snapshot)].map(([id, s]) => [id, Math.round(s.score * 10) / 10]));
}

function standings(snapshot: Snapshot) {
  let out = standingsCache.get(snapshot);
  if (out) return out;
  const best = selectVariants(
    computeIndex(snapshot, { ...defaultConfig(snapshot), variants: "all", costBasis: "api" }).ranked,
    "best",
  );
  standingsCache.set(
    snapshot,
    (out = new Map(best.map((r, place) => [r.model.id, { place, score: r.score, cost: r.costUsd }]))),
  );
  return out;
}

const replacedCache = new WeakMap<Snapshot, Map<string, string>>();
/**
 * Older versions the site's default views leave out (`supersededModelIds`), and older versions the default index cannot rank at all, each with the
 * newest version of its line. Old models a plan still sells cheaply would otherwise lift its figure with multiples nobody picks.
 */
function replaced(snapshot: Snapshot) {
  let out = replacedCache.get(snapshot);
  if (out) return out;
  // The newest of a line is the latest released, the version number deciding only between undated models: Grok 4.20 (March) is older than Grok 4.7.
  const newest = new Map<string, { version: number; id: string; releaseDate?: string }>();
  const later = (a: { version: number; releaseDate?: string }, b?: { version: number; releaseDate?: string }) =>
    !b || (a.releaseDate && b.releaseDate ? a.releaseDate > b.releaseDate : a.version > b.version);
  for (const m of snapshot.models) {
    const l = modelLine(m.labId, m.name),
      me = l && { version: l.version, id: m.id, releaseDate: m.releaseDate };
    if (l && me && later(me, newest.get(l.key))) newest.set(l.key, me);
  }
  const byId = new Map(snapshot.models.map((m) => [m.id, m]));
  const index = computeIndex(snapshot, defaultConfig(snapshot), PAGE_VIEW),
    ranked = new Set(index.ranked.map((r) => r.model.id));
  const old = [...index.autoHidden, ...snapshot.models.filter((m) => !ranked.has(m.id)).map((m) => m.id)];
  out = new Map(
    old.flatMap((id) => {
      const m = byId.get(id),
        l = m && modelLine(m.labId, m.name),
        n = l && newest.get(l.key);
      return n && m && n.id !== id && later(n, { version: l.version, releaseDate: m.releaseDate })
        ? [[id, n.id] as const]
        : [];
    }),
  );
  replacedCache.set(snapshot, out);
  return out;
}

/** Every paid plan with what each of its models gives per dollar at API prices, most generous plan first. Unmeasured models come last. */
export function planSubsidies(snapshot: Snapshot): PlanSubsidy[] {
  const plans = new Map<string, Omit<PlanSubsidy, "median">>(),
    models = new Map(snapshot.models.map((m) => [m.id, m])),
    ranks = standings(snapshot),
    older = replaced(snapshot);
  const standing = (id: string): Standing | undefined => {
    const s = ranks.get(id);
    return s?.cost != null ? { score: s.score, cost: s.cost } : undefined;
  };
  for (const [id, offers] of plansData(snapshot).offers)
    for (const p of offers) {
      const m = models.get(id);
      if (p.free || !m) continue;
      const row = plans.get(p.plan) ?? plans.set(p.plan, { plan: p.plan, feeUsd: p.feeUsd, models: [] }).get(p.plan)!;
      row.models.push({
        id,
        name: m.name,
        lab: m.labId,
        ...(p.ratio ? { multiple: 1 / p.ratio } : {}),
        ...(p.assumed ? { assumed: true as const } : {}),
        ...(p.halfLimit ? { halfLimit: true as const } : {}),
        ...(p.preliminary ? { preliminary: p.preliminary } : {}),
      });
    }
  for (const p of plans.values()) {
    // An older version a newer one replaces goes first (old models a plan still sells cheaply would lift its figure with multiples nobody picks),
    // then a model another on the plan beats on score and cost.
    const beaten = new Map<string, Beaten>(
      p.models.flatMap((m) => {
        const by = older.get(m.id);
        return by ? [[m.id, { by, why: "replaces it" as const }]] : [];
      }),
    );
    for (const [id, b] of beatenOnPlan(
      p.models.map((m) => m.id).filter((id) => !beaten.has(id)),
      standing,
    ))
      beaten.set(id, b);
    // A plan whose every measured model is beaten (by ones it sells unmeasured) keeps them all rather than reading as unmeasured.
    if (p.models.some((m) => m.multiple != null && !beaten.has(m.id)))
      for (const m of p.models) {
        const b = beaten.get(m.id);
        if (b) m.beatenBy = { name: models.get(b.by)!.name, why: b.why };
      }
  }
  return [...plans.values()]
    .map((p) => ({
      ...p,
      median: median(counted(p.models).map((m) => m.multiple)),
      models: p.models.sort((a, b) => (b.multiple ?? -1) - (a.multiple ?? -1) || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.median - a.median || a.plan.localeCompare(b.plan));
}

/** Who sells a plan, read from its name, and whose models count as the seller's own. Logos are listed in `data/lab-logos.ts` under the seller id (or a lab id it is an alias of). */
const SELLERS: { id: string; name: string; plans: RegExp; lab?: string }[] = [
  { id: "anthropic", name: "Anthropic", plans: /^Claude\b/, lab: "anthropic" },
  { id: "openai", name: "OpenAI", plans: /^ChatGPT\b/, lab: "openai" },
  { id: "google", name: "Google", plans: /^Google AI\b/, lab: "google" },
  { id: "xai", name: "xAI", plans: /^(SuperGrok|X (Plus|Premium|Super|Ultra))\b/, lab: "xai" },
  { id: "cursor", name: "Cursor", plans: /^Cursor\b/, lab: "cursor" },
  { id: "kimi", name: "Kimi", plans: /^Kimi\b/, lab: "moonshot" },
  { id: "zhipu", name: "Z.ai", plans: /^GLM\b/, lab: "zhipu" },
  { id: "minimax", name: "MiniMax", plans: /^MiniMax\b/, lab: "minimax" },
  { id: "xiaomi", name: "Xiaomi", plans: /^MiMo\b/, lab: "xiaomi" },
  { id: "tencent", name: "Tencent", plans: /^Tencent\b/, lab: "tencent" },
  { id: "alibaba", name: "Alibaba", plans: /^(阿里云|Alibaba\b|Qwen\b)/, lab: "alibaba" },
  { id: "mistral", name: "Mistral", plans: /^Mistral\b/, lab: "mistral" },
  { id: "meta", name: "Meta", plans: /^Muse Code\b/, lab: "meta" },
  { id: "stepfun", name: "StepFun", plans: /^Step Plan\b/, lab: "stepfun" },
  { id: "opencode", name: "OpenCode", plans: /^OpenCode\b/ },
  { id: "commandcode", name: "Command Code", plans: /^Command Code\b/ },
  { id: "factory", name: "Factory", plans: /^Droid\b/ },
  { id: "ollama", name: "Ollama", plans: /^Ollama\b/ },
  { id: "devin", name: "Devin", plans: /^Devin\b/, lab: "cognition" },
  { id: "deeprelay", name: "DeepRelay", plans: /^DeepRelay\b/ },
  { id: "opendesign", name: "OpenDesign", plans: /^OpenDesign\b/ },
];
const sharedWords = (a: string, b: string) => {
  const x = a.split(/\s+/),
    y = b.split(/\s+/),
    n = x.findIndex((w, i) => w !== y[i]);
  return x.slice(0, n < 0 ? x.length : n).join(" ");
};
const earlier = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? Infinity) - (b[i] ?? Infinity);
    if (d) return d;
  }
  return 0;
};

const sellersCache = new WeakMap<Snapshot, SubsidySeller[]>();
/** Plans grouped by the company selling them, the most generous default plan first. Plans no longer sold come last in a company's list. */
export function subsidySellers(snapshot: Snapshot): SubsidySeller[] {
  const hit = sellersCache.get(snapshot);
  if (hit) return hit;
  const defaults = new Map<string, number>();
  for (const m of plansData(snapshot).prices.models) {
    const own = m.free ? m.paid : m,
      plan = own && soldAs(own.plan);
    if (plan) defaults.set(plan, (defaults.get(plan) ?? 0) + 1);
  }
  const place = new Map([...standings(snapshot)].map(([id, s]) => [id, s.place]));
  const groups = new Map<string, { seller: SubsidySeller; lab?: string }>();
  for (const plan of planSubsidies(snapshot)) {
    // A seller not listed yet still gets one row: its plans open with the same word, and the row takes the words they share ("Step Plan").
    const known = SELLERS.find((s) => s.plans.test(plan.plan)),
      id = known?.id ?? plan.plan.split(/\s+/)[0],
      group =
        groups.get(id) ??
        groups.set(id, { seller: { id, name: known?.name ?? plan.plan, plans: [] }, lab: known?.lab }).get(id)!;
    if (!known) group.seller.name = sharedWords(group.seller.name, plan.plan);
    group.seller.plans.push(plan);
  }
  const out = [...groups.values()]
    .map(({ seller, lab }) => {
      const ranks = (p: PlanSubsidy) =>
        p.models.flatMap((m) => (m.lab === lab ? (place.get(m.id) ?? []) : [])).sort((a, b) => a - b);
      const byFee = (a: PlanSubsidy, b: PlanSubsidy) =>
        Number(closed(a.plan)) - Number(closed(b.plan)) ||
        (a.feeUsd ?? Infinity) - (b.feeUsd ?? Infinity) ||
        a.plan.localeCompare(b.plan);
      const yuan = (p: PlanSubsidy) => Number(/ ¥\d/.test(p.plan));
      const byDefault = (a: PlanSubsidy, b: PlanSubsidy) =>
        Number(closed(a.plan)) - Number(closed(b.plan)) ||
        yuan(a) - yuan(b) ||
        earlier(ranks(a), ranks(b)) ||
        (lab ? (defaults.get(b.plan) ?? 0) - (defaults.get(a.plan) ?? 0) : 0) ||
        b.models.length - a.models.length ||
        byFee(a, b);
      // Among models with no figure yet, the seller's own best-ranked come first.
      const order = (p: PlanSubsidy) => ({
        ...p,
        models: [...p.models].sort(
          (a, b) =>
            (b.multiple ?? -1) - (a.multiple ?? -1) ||
            Number(b.lab === lab) - Number(a.lab === lab) ||
            (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) ||
            a.name.localeCompare(b.name),
        ),
      });
      const [first, ...rest] = [...seller.plans].sort(byDefault);
      return { ...seller, plans: [first, ...rest.sort(byFee)].map(order) };
    })
    .sort((a, b) => b.plans[0].median - a.plans[0].median || a.name.localeCompare(b.name));
  sellersCache.set(snapshot, out);
  return out;
}
