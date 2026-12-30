import { describe, expect, it } from "vitest";
import type { Snapshot } from "./types";
import { LABS } from "./normalize";
import { computeIndex, type IndexConfig } from "../engine";
import { decodeIndex, encodeIndex } from "../lib/url";
import { clientSnapshot } from "./client-snapshot";
import {
  countedResets,
  extraWeeks,
  hasFableGrant,
  livePlanPromos,
  planResetBoosts,
  planResetNote,
  planResetRows,
  promoOn,
  resetBoostFor,
} from "./plan-resets";
import { livePromos, resetView } from "../lib/plan-resets-view";
import {
  blendedApiPrice,
  currentPlanName,
  CODEX_LIMITS_BENCHMARK,
  measuredTokenMixes,
  offPeakOf,
  peakKind,
  planDisplayName,
  planReadings,
  subscriptionPlanOptions,
  subscriptionPrices,
  SUBSCRIPTION_BENCHMARK,
  tokenPrice,
  type SubscriptionDetails,
} from "./subscription";

const standard = { cache: 0.97, input: 0.025, output: 0.005 };
const plan = (name: string, extra: Partial<SubscriptionDetails> = {}): Record<string, unknown> => ({
  plan: name,
  feeUsd: 20,
  confidence: "high",
  mix: standard,
  plans: [],
  ...extra,
});

function snap(): Snapshot {
  const models = [
    { id: "a", name: "A", labId: "anthropic", kind: "llm", reasoning: true, aliases: [], releaseDate: "2026-06-01" },
    { id: "b", name: "B", labId: "openai", kind: "llm", reasoning: true, aliases: [], releaseDate: "2026-05-01" },
    { id: "c", name: "C", labId: "google", kind: "llm", reasoning: false, aliases: [], releaseDate: "2026-07-01" },
  ] as Snapshot["models"];
  const aa = (input: number, output: number, cacheHitPrice: number | null, cacheWritePrice: number | null) => ({
    id: "x",
    slug: "x",
    name: "x",
    url: "",
    metadata: { price1mInputTokens: input, price1mOutputTokens: output, cacheHitPrice, cacheWritePrice },
  });
  const variants = [
    { id: "a@high", modelId: "a", effort: "high", sourceModel: aa(4, 20, 0.2, 5) },
    { id: "a@max", modelId: "a", effort: "max", sourceModel: aa(4, 20, 0.2, 5) },
    { id: "b@xhigh", modelId: "b", effort: "xhigh", sourceModel: aa(2, 10, null, null) },
    { id: "c@default", modelId: "c", effort: "default" },
  ] as Snapshot["variants"];
  const benchmarks = [
    {
      id: "swe",
      name: "SWE",
      sourceId: "s",
      url: "",
      description: "",
      unit: "percent",
      higherIsBetter: true,
      category: "coding",
    },
    {
      id: "aa-cost-per-task-index",
      name: "Cost",
      sourceId: "s",
      url: "",
      description: "",
      unit: "usd",
      higherIsBetter: false,
      category: "cost",
    },
    {
      id: SUBSCRIPTION_BENCHMARK,
      name: "Subscription price",
      sourceId: "realapipricing",
      url: "",
      description: "",
      unit: "usd",
      higherIsBetter: false,
      category: "cost",
      proxy: true,
    },
  ] as Snapshot["benchmarks"];
  const o = (benchmarkId: string, variantId: string, value: number, details?: Record<string, unknown>) => ({
    benchmarkId,
    variantId,
    value,
    observedAt: "",
    sourceUrl: "",
    details,
  });
  const observations = [
    o("swe", "a@high", 70),
    o("swe", "a@max", 80),
    o("swe", "b@xhigh", 75),
    o("swe", "c@default", 60),
    o("aa-cost-per-task-index", "a@max", 12),
    o("aa-cost-per-task-index", "a@high", 4),
    o("aa-cost-per-task-index", "b@xhigh", 7),
    o("aa-cost-per-task-index", "c@default", 5),
    // a: Anthropic workload (fresh input billed as cache writes), priced from the source's own list price.
    o(
      SUBSCRIPTION_BENCHMARK,
      "a@max",
      0.00419,
      plan("Claude Max", {
        mix: { cache: 0.97, input: 0, cacheWrite: 0.025, output: 0.005 },
        listPrice: { cached: 0.2, input: 4, output: 20 },
      }),
    ),
    // b: no list price from the source, so Artificial Analysis prices; its cache price is unpublished.
    o(SUBSCRIPTION_BENCHMARK, "b@xhigh", 0.0294, plan("ChatGPT Plus")),
  ];
  return {
    version: 1,
    date: "2026-09-05",
    generatedAt: "",
    labs: LABS,
    models,
    variants,
    benchmarks,
    observations,
    series: [],
    sources: [],
  };
}

const base: IndexConfig = {
  id: "t",
  name: "t",
  weights: { swe: 100 },
  required: [],
  cutoff: 5,
  estimateMissing: true,
  variants: "all",
  effortMatching: "strict",
  releasedAfter: "",
};
const costs = (config: IndexConfig) =>
  Object.fromEntries(computeIndex(snap(), config).ranked.map((r) => [r.variant.id, r.costUsd]));

describe("measured token mixes", () => {
  const measured = {
    cache: 0.98,
    input: 0.0004,
    cacheWrite: 0.0166,
    output: 0.003,
    harness: "claudeAgent",
    tokens: 5e10,
    start: "2026-10-26",
    end: "2026-11-01",
    confidence: "medium" as const,
  };
  const usage = {
    benchmarkId: "t3-usage-share",
    variantId: "a@max",
    value: 1,
    observedAt: "",
    sourceUrl: "",
    details: { tokenMix: measured },
  };
  const withUsage = (): Snapshot => {
    const s = snap();
    return { ...s, observations: [...s.observations, usage] };
  };
  it("prices tokens at the measured mix, falling back to the plan's assumed mix", () => {
    const a = tokenPrice(withUsage(), "a")!;
    expect(a.mix).toBe(measuredTokenMixes(withUsage()).get("a"));
    expect(a.apiUsd).toBeCloseTo(0.98 * 0.2 + 0.0004 * 4 + 0.0166 * 5 + 0.003 * 20, 6);
    expect(a.standardUsd).toBeCloseTo(0.394, 6);
    expect(a.subscription?.plan).toBe("Claude Max");
    expect(a.subscription!.usd / a.apiUsd).toBeCloseTo(subscriptionPrices(withUsage()).get("a")!.ratio, 6);
    expect(tokenPrice(snap(), "a")).toMatchObject({ mix: { cacheWrite: 0.025 } });
    expect(tokenPrice(snap(), "a")?.measured).toBeUndefined();
  });
  it("leaves a plan's share of API price, and so cost per task, unchanged", () => {
    expect(subscriptionPrices(withUsage()).get("a")?.ratio).toBeCloseTo(subscriptionPrices(snap()).get("a")!.ratio, 10);
  });
  it("survives the client snapshot", () => {
    expect(measuredTokenMixes(clientSnapshot(withUsage())).get("a")).toEqual(measured);
  });
});

describe("subscription cost basis", () => {
  it("blends API prices at the plan's workload, with the source's defaults for unpublished cache prices", () => {
    expect(blendedApiPrice({ input: 4, output: 20, cached: 0.2 }, standard)).toBeCloseTo(0.394, 6);
    expect(
      blendedApiPrice(
        { input: 4, output: 20, cached: 0.2 },
        { cache: 0.97, input: 0, cacheWrite: 0.025, output: 0.005 },
      ),
    ).toBeCloseTo(0.419, 6);
    expect(blendedApiPrice({ input: 2, output: 10 }, standard)).toBeCloseTo(0.294, 6);
  });
  it("derives each model's share of API price from its plan's token price", () => {
    const prices = subscriptionPrices(snap());
    expect(prices.get("a")).toMatchObject({ plan: "Claude Max", confidence: "high" });
    expect(prices.get("a")!.ratio).toBeCloseTo(0.01, 6);
    expect(prices.get("b")!.ratio).toBeCloseTo(0.1, 6);
    expect(prices.has("c")).toBe(false);
  });
  it("prices a new OpenAI model from Codex's message limits against measured models, until it has plan data of its own", () => {
    const sn = snap();
    const aa = (input: number, output: number) => ({
      id: "t",
      slug: "t",
      name: "t",
      url: "",
      metadata: { price1mInputTokens: input, price1mOutputTokens: output },
    });
    const codex = (variantId: string, value: number) => ({
      benchmarkId: CODEX_LIMITS_BENCHMARK,
      variantId,
      value,
      observedAt: "",
      sourceUrl: "",
    });
    // The only measured model codex lists pays 10% of API price, so an unmeasured one is estimated at the same share, whatever its API price or messages.
    const withTerra = {
      ...sn,
      variants: [
        ...sn.variants,
        { id: "gpt-6.1-terra@default", modelId: "gpt-6.1-terra", effort: "default", sourceModel: aa(4, 20) },
      ] as Snapshot["variants"],
      observations: [...sn.observations, codex("b@xhigh", 50), codex("gpt-6.1-terra@default", 100)],
    };
    const terra = subscriptionPrices(withTerra).get("gpt-6.1-terra")!;
    expect(terra.ratio).toBeCloseTo(subscriptionPrices(withTerra).get("b")!.ratio, 9);
    expect(terra).toMatchObject({ plan: "ChatGPT Plus", confidence: "estimated from the median share of b" });
    // Its own plan row wins.
    const own = {
      ...withTerra,
      observations: [
        ...withTerra.observations,
        {
          benchmarkId: SUBSCRIPTION_BENCHMARK,
          variantId: "gpt-6.1-terra@default",
          value: 0.01,
          observedAt: "",
          sourceUrl: "",
          details: plan("ChatGPT Plus", { ratio: 0.01 }),
        },
      ],
    };
    expect(subscriptionPrices(own).get("gpt-6.1-terra")).toMatchObject({ ratio: 0.01, confidence: "high" });
    // A row measured only on a list-only plan (Devin Max) leaves the estimate in place.
    const listOnly = {
      ...withTerra,
      observations: [
        ...withTerra.observations,
        {
          benchmarkId: SUBSCRIPTION_BENCHMARK,
          variantId: "gpt-6.1-terra@default",
          value: 0.001,
          observedAt: "",
          sourceUrl: "",
          details: { ...plan("Devin Max", { ratio: 0.001 }), listOnly: true },
        },
      ],
    };
    expect(subscriptionPrices(listOnly).get("gpt-6.1-terra")).toMatchObject({
      plan: "ChatGPT Plus",
      confidence: "estimated from the median share of b",
    });
    // No limits published, no guess.
    expect(subscriptionPrices({ ...withTerra, observations: sn.observations }).has("gpt-6.1-terra")).toBe(false);
  });
  it("estimates a just-launched OpenAI model with no list price yet from its launch cost per task", () => {
    const sn = snap();
    const codex = (variantId: string, value: number) => ({
      benchmarkId: CODEX_LIMITS_BENCHMARK,
      variantId,
      value,
      observedAt: "",
      sourceUrl: "",
    });
    // No Artificial Analysis record (so no list price), but a cost per task from the lab's launch post and a Codex limit.
    const fresh = {
      ...sn,
      variants: [
        ...sn.variants,
        { id: "gpt-6.2-sol@max", modelId: "gpt-6.2-sol", effort: "max" },
      ] as Snapshot["variants"],
      observations: [
        ...sn.observations,
        codex("b@xhigh", 50),
        codex("gpt-6.2-sol@max", 55),
        {
          benchmarkId: "aa-cost-per-task-index",
          variantId: "gpt-6.2-sol@max",
          value: 1.01,
          observedAt: "",
          sourceUrl: "",
          details: { launchClaim: { by: "OpenAI", published: "2026-11-17" } },
        },
      ],
    };
    expect(subscriptionPrices(fresh).get("gpt-6.2-sol")).toMatchObject({
      ratio: subscriptionPrices(fresh).get("b")!.ratio,
      confidence: "estimated from the median share of b",
    });
    // Without either a price or a cost, nothing to scale.
    expect(
      subscriptionPrices({
        ...fresh,
        observations: fresh.observations.filter((o) => o.benchmarkId !== "aa-cost-per-task-index"),
      }).has("gpt-6.2-sol"),
    ).toBe(false);
  });
  it("leaves costs untouched when the index asks for the API basis", () => {
    expect(costs({ ...base, costBasis: "api" })).toEqual({ "a@max": 12, "a@high": 4, "b@xhigh": 7, "c@default": 5 });
    expect(computeIndex(snap(), { ...base, costBasis: "api" }).ranked.every((r) => r.costPlan === undefined)).toBe(
      true,
    );
  });
  it("prices by subscription unless the index asks for API", () => {
    expect(costs(base)).toEqual(costs({ ...base, costBasis: "subscription" }));
  });
  it("scales every effort of a subscribed model and keeps API cost for models without a plan", () => {
    const ranked = computeIndex(snap(), { ...base, costBasis: "subscription" }).ranked;
    const by = Object.fromEntries(ranked.map((r) => [r.variant.id, r]));
    expect(by["a@max"].costUsd).toBeCloseTo(0.12, 6);
    expect(by["a@high"].costUsd).toBeCloseTo(0.04, 6);
    expect(by["b@xhigh"].costUsd).toBeCloseTo(0.7, 6);
    expect(by["c@default"].costUsd).toBe(5);
    expect(by["a@high"].costPlan?.plan).toBe("Claude Max");
    expect(by["a@high"].costSource).toContain("Claude Max, 1% of API price at full use");
    expect(by["c@default"].costPlan).toBeUndefined();
    // The frontier follows the adjusted costs: the cheapest subscribed effort now undercuts the unsubscribed model.
    expect(
      ranked
        .filter((r) => r.onFrontier)
        .map((r) => r.variant.id)
        .sort(),
    ).toEqual(["a@high", "a@max"]);
  });
  it("takes a curated ratio as is, without a token mix or list price", () => {
    const snapshot = snap();
    snapshot.observations.push({
      ...snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK)!,
      variantId: "c@default",
      value: 0.5,
      details: { plan: "Curated", ratio: 1 / 6, confidence: "medium", plans: [] },
    });
    expect(subscriptionPrices(snapshot).get("c")).toMatchObject({ ratio: 1 / 6, plan: "Curated" });
  });
  it("gives a model assumed to match another's subsidy that model's share of API price, even at a different list price", () => {
    const snapshot = snap();
    const a = snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && o.variantId === "a@max")!;
    snapshot.variants.find((v) => v.id === "c@default")!.sourceModel = {
      id: "c",
      slug: "c",
      name: "c",
      url: "",
      metadata: { price1mInputTokens: 8, price1mOutputTokens: 40, cacheHitPrice: 0.4 },
    } as Snapshot["variants"][number]["sourceModel"];
    snapshot.observations.push({
      ...a,
      variantId: "c@default",
      details: {
        ...(a.details as Record<string, unknown>),
        plan: "Claude Max (assumed same as A)",
        sameAs: "a",
        confidence: "assumed",
      },
    });
    const prices = subscriptionPrices(snapshot);
    expect(prices.get("c")).toMatchObject({ plan: "Claude Max (assumed same as A)", confidence: "assumed" });
    expect(prices.get("c")!.ratio).toBeCloseTo(prices.get("a")!.ratio, 9);
    const c = computeIndex(snapshot, { ...base, variants: "all" }).ranked.find((r) => r.variant.id === "c@default")!;
    expect(c.costUsd).toBeCloseTo(5 * prices.get("a")!.ratio, 9);
    expect(c.costSource).toContain("assumed same as A");
  });
  it("prices a free tier (ratio 0) at $0 and says where it is free", () => {
    const snapshot = snap();
    snapshot.observations.push({
      ...snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK)!,
      variantId: "c@default",
      value: 0,
      details: { plan: "OpenCode Zen free tier", ratio: 0, confidence: "high", plans: [] },
    });
    expect(subscriptionPrices(snapshot).get("c")).toMatchObject({ ratio: 0 });
    const c = computeIndex(snapshot, { ...base, variants: "all" }).ranked.find((r) => r.variant.id === "c@default")!;
    expect(c.costUsd).toBe(0);
    expect(c.costSource).toContain("free on OpenCode Zen free tier");
  });
  it("keeps a plan chosen under its former name, on new and old snapshots", () => {
    const snapshot = snap();
    const b = snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && o.variantId === "b@xhigh")!;
    const priced = (name: string, want: string) => {
      b.details = plan("Claude Pro", {
        feeUsd: 20,
        plans: [
          { plan: name, feeUsd: 200, usdPerMtok: 0.02, confidence: "medium" },
          { plan: "Claude Pro", feeUsd: 20, usdPerMtok: 0.0147, confidence: "high" },
        ],
      });
      return subscriptionPrices(snapshot, { openai: want }).get("b");
    };
    expect(priced("Claude Ultra", "Claude Max 20x")).toMatchObject({ plan: "Claude Ultra", feeUsd: 200 });
    expect(priced("Claude Max 20x", "Claude Ultra")).toMatchObject({ plan: "Claude Max 20x", feeUsd: 200 });
    expect(currentPlanName("Claude Max 20x")).toBe("Claude Ultra");
  });
  it("survives the client snapshot, which drops other scraper details", () => {
    expect(subscriptionPrices(clientSnapshot(snap())).get("a")!.ratio).toBeCloseTo(0.01, 6);
  });
  it("prices a lab at the plan the viewer picked, where the model was measured on it, and lists each lab's plans by fee", () => {
    const snapshot = snap();
    const b = snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && o.variantId === "b@xhigh")!;
    b.details = plan("ChatGPT Pro 10x", {
      feeUsd: 100,
      confidence: "medium",
      plans: [
        { plan: "ChatGPT Pro 20x", feeUsd: 200, usdPerMtok: 0.0147, confidence: "medium" },
        { plan: "ChatGPT Pro 10x", feeUsd: 100, usdPerMtok: 0.0147, confidence: "medium" },
        { plan: "ChatGPT Plus", feeUsd: 20, usdPerMtok: 0.0294, confidence: "high" },
      ],
    });
    b.value = 0.0147;
    const median = subscriptionPrices(snapshot),
      plus = subscriptionPrices(snapshot, { openai: "ChatGPT Plus" });
    expect(plus.get("b")).toMatchObject({ plan: "ChatGPT Plus", feeUsd: 20, confidence: "high" });
    expect(plus.get("b")!.ratio).toBeCloseTo(median.get("b")!.ratio * 2, 9);
    // Another lab's pick, or a plan the model has no measurement on, leaves it at its median plan.
    expect(subscriptionPrices(snapshot, { anthropic: "ChatGPT Plus" }).get("b")).toEqual(median.get("b"));
    expect(subscriptionPrices(snapshot, { openai: "ChatGPT Business" }).get("b")).toEqual(median.get("b"));
    const cost = (plans?: Record<string, string>) =>
      computeIndex(snapshot, { ...base, variants: "all", subscriptionPlans: plans }).ranked.find(
        (r) => r.variant.id === "b@xhigh",
      )!;
    expect(cost({ openai: "ChatGPT Plus" }).costUsd).toBeCloseTo(cost().costUsd! * 2, 9);
    expect(cost({ openai: "ChatGPT Plus" }).costSource).toContain("ChatGPT Plus");
    expect(subscriptionPlanOptions(snapshot)).toEqual([
      {
        labId: "openai",
        plans: [
          { plan: "ChatGPT Plus", feeUsd: 20, models: 1 },
          { plan: "ChatGPT Pro 10x", feeUsd: 100, models: 1 },
          { plan: "ChatGPT Pro 20x", feeUsd: 200, models: 1 },
        ],
        median: [{ plan: "ChatGPT Pro 10x", models: 1 }],
      },
    ]);
    const link = encodeIndex({
      ...base,
      subscriptionPlans: { openai: "ChatGPT Plus", zhipu: "GLM Coding Lite (老客 ¥49), 闲时|x:y" },
    });
    expect(decodeIndex(link, "t")!.subscriptionPlans).toEqual({
      openai: "ChatGPT Plus",
      zhipu: "GLM Coding Lite (老客 ¥49), 闲时|x:y",
    });
    expect(encodeIndex(base)).not.toContain("plans=");
  });
  it("labels an assumed model with the plan the model it copies is priced at", () => {
    const snapshot = snap();
    const b = snapshot.observations.find((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && o.variantId === "b@xhigh")!;
    b.details = plan("ChatGPT Pro 10x", {
      feeUsd: 100,
      plans: [
        { plan: "ChatGPT Pro 10x", feeUsd: 100, usdPerMtok: 0.0147, confidence: "medium" },
        { plan: "ChatGPT Plus", feeUsd: 20, usdPerMtok: 0.0294, confidence: "high" },
      ],
    });
    snapshot.observations.push({
      ...b,
      variantId: "c@default",
      details: {
        ...(b.details as Record<string, unknown>),
        plan: "ChatGPT Pro 10x (assumed same as B)",
        sameAs: "b",
        confidence: "assumed",
        plans: [],
      },
    });
    expect(subscriptionPrices(snapshot).get("c")!.plan).toBe("ChatGPT Pro 10x (assumed same as B)");
    expect(subscriptionPrices(snapshot, { openai: "ChatGPT Plus" }).get("c")).toMatchObject({
      plan: "ChatGPT Plus (assumed same as B)",
      feeUsd: 20,
    });
  });
  it("round-trips through share links, omitting the default", () => {
    expect(encodeIndex(base)).not.toContain("costbasis");
    expect(encodeIndex({ ...base, costBasis: "subscription" })).not.toContain("costbasis");
    const encoded = encodeIndex({ ...base, costBasis: "api" });
    expect(encoded).toContain("costbasis=api");
    expect(decodeIndex(encoded, "t")!.costBasis).toBe("api");
    expect(decodeIndex(encoded.replace("api", "nope"), "t")!.costBasis).toBeUndefined();
  });
});

describe("plan limit resets", () => {
  const ev = (at: string, kind: "reset" | "banked" | "both" = "reset", scope = "all", refills?: "fable") => ({
    at,
    kind,
    scope,
    ...(refills ? { refills } : {}),
  });
  /** The snapshot as of 2026-09-05T12:00Z with OpenAI having reset three times in the last 30 days (plus a banked one, an older one and a partial one). */
  const withResets = (): Snapshot => ({
    ...snap(),
    generatedAt: "2026-09-05T12:00:00Z",
    planResets: [
      {
        labId: "openai",
        plan: "Codex",
        source: "t",
        url: "",
        events: [
          ev("2026-07-01T00:00:00Z"),
          ev("2026-08-07T00:00:00Z"),
          ev("2026-08-10T00:00:00Z"),
          ev("2026-08-20T00:00:00Z", "both"),
          ev("2026-08-25T00:00:00Z", "banked"),
          ev("2026-08-28T00:00:00Z", "reset", "affected users"),
          ev("2026-09-06T00:00:00Z"),
        ],
      },
      {
        labId: "anthropic",
        plan: "Claude",
        source: "t",
        url: "",
        events: [ev("2026-06-01T00:00:00Z"), ev("2026-08-30T00:00:00Z")],
      },
    ],
  });
  const cost = (sn: Snapshot, config: IndexConfig, id: string) =>
    computeIndex(sn, config).ranked.find((r) => r.variant.id === id)!;

  it("counts regular and banked resets in the last 30 days, each once: not partial ones, older ones or future ones", () => {
    const boosts = planResetBoosts(withResets());
    // Three regular resets (Aug 7, Aug 10 and the regular half of Aug 20's "both"), plus the banked half of that one and Aug 25's banked reset.
    expect(boosts.get("openai")).toMatchObject({ resets: 5, banked: 2, clock: "restart" });
    expect(boosts.get("anthropic")).toMatchObject({ resets: 1, banked: 0, clock: "fixed" });
    expect(countedResets([ev("2026-09-04T00:00:00Z", "banked")], Date.parse("2026-09-05T00:00:00Z"))).toHaveLength(1);
  });

  it("a Claude reset is a whole extra allowance, because its weekly clock does not move", () => {
    const b = planResetBoosts(withResets()).get("anthropic")!;
    expect(b.weeks).toBe(1);
    expect(b.boost).toBeCloseTo(1 + 1 / (30 / 7), 9);
  });

  it("an OpenAI reset restarts the week, so it adds only the part of the week it skips", () => {
    // Aug 7 lands 37 days after the Jul 1 reset (2 days into a 7-day clock), Aug 10 lands 3 days after it, Aug 20 lands 10 days after it (3 days into the next week).
    const b = planResetBoosts(withResets()).get("openai")!;
    // Two banked resets on top, each worth the average half week: they are applied at a time Priors cannot see, and do not move the clock.
    expect(b.weeks).toBeCloseTo(1 - 2 / 7 + (1 - 3 / 7) + (1 - 3 / 7) + 0.5 + 0.5, 9);
    expect(b.boost).toBeCloseTo(1 + 20 / 30, 9);
    // Resets that come every day or two replace the whole weekly schedule: the extra weeks approach resets minus the weeks they replace.
    const daily = Array.from({ length: 12 }, (_, i) =>
      ev(new Date(Date.parse("2026-08-10T00:00:00Z") + i * 2 * 86_400_000).toISOString()),
    );
    // The first has no earlier reset on record (counted as landing mid-week); each later one lands 2 days into the week it restarted.
    expect(extraWeeks(daily, Date.parse("2026-09-05T00:00:00Z"), "restart")).toBeCloseTo(0.5 + 11 * (1 - 2 / 7), 9);
    expect(extraWeeks(daily, Date.parse("2026-09-05T00:00:00Z"), "fixed")).toBe(12);
    // A reset a whole number of weeks after the last lands as a week begins anyway: it replaces nothing, so it adds a whole allowance.
    expect(
      extraWeeks(
        [ev("2026-07-20T00:00:00Z"), ev("2026-08-10T00:00:00Z")],
        Date.parse("2026-09-05T00:00:00Z"),
        "restart",
      ),
    ).toBeCloseTo(1, 9);
    // Google: each subscriber's week starts at their own first use, so a reset is worth half an allowance however close the last one was.
    expect(
      extraWeeks(
        [ev("2026-11-20T00:00:00Z"), ev("2026-11-26T07:17:00Z")],
        Date.parse("2026-11-27T00:00:00Z"),
        "rolling",
      ),
    ).toBeCloseTo(1, 9);
    // Since December 24, 2026 they leave the weekly refresh alone, so each is a whole allowance.
    expect(
      extraWeeks(
        [ev("2026-12-05T22:05:00Z"), ev("2026-12-24T22:51:00Z"), ev("2026-12-28T21:11:00Z")],
        Date.parse("2026-12-30T00:00:00Z"),
        "rolling",
      ),
    ).toBeCloseTo(2.5, 9);
  });

  it("when turned on, makes the lab's plan cheaper by that factor, and leaves other labs, API pricing and the default alone", () => {
    const sn = withResets(),
      on = { ...base, costBasis: "subscription" as const, planResets: true },
      boost = planResetBoosts(sn).get("openai")!.boost;
    const plain = cost(snap(), on, "b@xhigh"),
      counted = cost(sn, on, "b@xhigh");
    expect(counted.costUsd).toBeCloseTo(plain.costUsd! / boost, 9);
    expect(counted.costPlan!.ratio).toBeCloseTo(0.1 / boost, 9);
    expect(counted.costSource).toContain("with 5 limit resets in 30 days (2 banked)");
    // Off by default, and older saved configs' `false` means off too.
    expect(cost(sn, { ...on, planResets: undefined }, "b@xhigh").costUsd).toBeCloseTo(plain.costUsd!, 9);
    expect(cost(sn, { ...on, planResets: false }, "b@xhigh").costUsd).toBeCloseTo(plain.costUsd!, 9);
    expect(cost(sn, { ...base, costBasis: "api" }, "b@xhigh").costUsd).toBe(7);
    // Anthropic's one reset is worth a whole week against the 4.29 in the window.
    expect(cost(sn, on, "a@max").costUsd).toBeCloseTo(cost(snap(), on, "a@max").costUsd! / (1 + 7 / 30), 9);
  });

  it("a reset refills the lab's own plans, never a reseller's", () => {
    const on = { ...base, costBasis: "subscription" as const, planResets: true },
      resold = (sn: Snapshot): Snapshot => ({
        ...sn,
        observations: sn.observations.map((o) =>
          o.benchmarkId === SUBSCRIPTION_BENCHMARK && o.variantId.startsWith("b@")
            ? { ...o, details: { ...o.details, plan: "Devin Max", plans: [] } }
            : o,
        ),
      });
    const plain = cost(resold(snap()), on, "b@xhigh");
    expect(plain.costPlan!.plan).toBe("Devin Max");
    expect(cost(resold(withResets()), on, "b@xhigh").costUsd).toBeCloseTo(plain.costUsd!, 9);
  });

  it("a Claude Fable grant adds half a week for Opus and a whole Fable allowance for Fable 5.2, per grant held", () => {
    const asOf = Date.parse("2026-11-13T12:00:00Z");
    const events = [
      ev("2026-11-09T19:21:45Z", "banked", "paid plans", "fable"),
      ev("2026-11-10T21:59:58Z", "banked", "Pro, Max, Ultra + Team"),
    ];
    // The full banked reset is a whole allowance for everyone; each Fable grant is half of one for Opus and a whole one for Fable.
    expect(extraWeeks(events, asOf, "fixed")).toBe(1.5);
    expect(extraWeeks(events, asOf, "fixed", 30, { fable: true })).toBe(2);
    expect(extraWeeks(events, asOf, "fixed", 30, { fableResets: 3 })).toBe(2.5);
    expect(extraWeeks(events, asOf, "fixed", 30, { fable: true, fableResets: 3 })).toBe(4);
    const sn: Snapshot = {
      ...snap(),
      generatedAt: "2026-11-13T12:00:00Z",
      planResets: [{ labId: "anthropic", plan: "Claude", source: "t", url: "", events }],
    };
    const b = planResetBoosts(sn).get("anthropic")!;
    expect(b).toMatchObject({ resets: 2, banked: 2, fableResets: 1, weeks: 1.5, fable: { weeks: 2 } });
    expect(resetBoostFor(b, "claude-fable-5.2")).toBeCloseTo(1 + 2 / (30 / 7), 9);
    expect(resetBoostFor(b, "claude-opus-5.5")).toBeCloseTo(1 + 1.5 / (30 / 7), 9);
    expect(planResetBoosts(sn, { fableResets: 3 }).get("anthropic")).toMatchObject({
      resets: 4,
      banked: 4,
      fableResets: 3,
    });
    expect(planResetRows(sn)[0].text).toBe(
      "2 resets in 30 days (2 banked, 1 of them Fable-only), plans 1.35× cheaper, Fable 1.47×",
    );
    expect(hasFableGrant(sn)).toBe(true);
    // The number held travels in links; 1, the assumption, stays out of the URL.
    expect(encodeIndex({ ...base, fableResets: 3 })).toContain("fresets=3");
    expect(encodeIndex({ ...base, fableResets: 1 })).not.toContain("fresets");
  });

  it("a running promotion divides the lab's own plan prices with resets off, ends at its stated time, and leaves resets alone", () => {
    const promo = { from: "2026-12-21T19:00:00Z", until: "2027-01-04T00:00:00Z", multiple: 2, url: "" };
    const events = [ev("2026-12-21T19:00:00Z", "banked", "Pro, Max, Ultra + Team")],
      at = (generatedAt: string): Snapshot => ({
        ...snap(),
        generatedAt,
        planResets: [{ labId: "anthropic", plan: "Claude", source: "t", url: "", events, promos: [promo] }],
      });
    const sub: IndexConfig = { ...base, costBasis: "subscription" },
      usd = (t: string, config = sub, id = "a@max") => cost(at(t), config, id).costUsd!;
    const before = usd("2026-12-21T18:59:59Z"),
      during = "2026-12-22T12:00:00Z";
    expect(subscriptionPrices(at(during)).get("a")!.plan).toMatch(/^Claude /);
    for (const t of ["2026-12-21T19:00:00Z", during, "2027-01-03T23:59:59Z"]) expect(usd(t)).toBeCloseTo(before / 2, 9);
    for (const t of ["2027-01-04T00:00:00Z", "2027-02-04T00:00:00Z"]) expect(usd(t)).toBeCloseTo(before, 9);
    // Another lab's plan, API pricing and history from before it are untouched.
    expect(usd(during, sub, "b@xhigh")).toBeCloseTo(usd("2026-12-21T18:59:59Z", sub, "b@xhigh"), 9);
    expect(usd(during, { ...base, costBasis: "api" })).toBeCloseTo(
      usd("2026-12-01T00:00:00Z", { ...base, costBasis: "api" }),
      9,
    );
    expect(cost(at(during), sub, "a@max").costSource).toMatch(/, 2x usage to Jan 3$/);
    expect(cost(at(during), sub, "a@max").costPlan?.promo).toEqual(promo);
    // Counting resets multiplies on top, and the settings row describes resets only.
    const b = planResetBoosts(at(during)).get("anthropic")!;
    expect(b.boost).toBeCloseTo(1 + 1 / (30 / 7), 9);
    expect(usd(during, { ...sub, planResets: true })).toBeCloseTo(before / 2 / b.boost, 9);
    expect(planResetRows(at(during))[0].text).toBe("1 reset in 30 days (1 banked), plans 1.23× cheaper");
    // Only the lab's own plans: a Claude model on someone else's keeps its price.
    const promos = livePlanPromos(at(during));
    expect([
      promoOn(promos, "anthropic", "Claude Max 5x")?.multiple,
      promoOn(promos, "anthropic", "Devin Pro"),
      promoOn(promos, "openai", "Claude Pro"),
    ]).toEqual([2, undefined, undefined]);
    expect(livePromos(at(during))).toEqual([
      { lab: "anthropic", plan: "Claude", multiple: 2, until: "January 3", url: "" },
    ]);
    expect(livePromos(at("2027-01-04T00:00:00Z"))).toEqual([]);
    expect(resetView(at(during)).rows[0].promos).toEqual([{ from: 1, to: 0, text: "2x usage, to Jan 3", url: "" }]);
  });

  it("does nothing for snapshots without reset data, and turning it on survives a link", () => {
    expect(planResetBoosts(snap()).size).toBe(0);
    expect(planResetNote(snap())).toBeUndefined();
    expect(planResetNote(withResets())).toMatch(
      /OpenAI: 5 resets in 30 days \(2 banked\).*Banked resets count once, when granted.*restarts the week/,
    );
    expect(planResetRows(withResets()).find((r) => r.lab === "OpenAI")?.text).toMatch(
      /^5 resets in 30 days \(2 banked\), plans .*× cheaper$/,
    );
    const encoded = encodeIndex({ ...base, planResets: true });
    expect(encoded).toContain("resets=on");
    expect(decodeIndex(encoded, "t")!.planResets).toBe(true);
    expect(decodeIndex(encodeIndex(base), "t")!.planResets).toBeUndefined();
    // Links from when resets counted by default said resets=off: that is now the default.
    expect(decodeIndex(`${encodeIndex(base)}|resets=off`, "t")!.planResets).toBeUndefined();
  });
});

describe("a list price Artificial Analysis does not use", () => {
  const mix = { cache: 0.85, input: 0.145, output: 0.005 };
  const argon = {
    benchmarkId: SUBSCRIPTION_BENCHMARK,
    variantId: "gemini-4@max",
    value: 0.303,
    details: {
      plan: "Google AI Pro",
      feeUsd: 19.99,
      confidence: "low",
      mix,
      listPrice: { cached: 0.1, input: 2, output: 10 },
      listUntil: "2026-12-01T00:00:00Z",
      plans: [],
    },
  };
  const carbon = {
    benchmarkId: SUBSCRIPTION_BENCHMARK,
    variantId: "gemini-4-carbon@max",
    value: 0.303,
    details: {
      plan: "Google AI Pro (assumed same as Argon)",
      sameAs: "gemini-4",
      confidence: "assumed",
      mix,
      plans: [],
    },
  };
  const aa = { price1mInputTokens: 4, price1mOutputTokens: 20, cacheHitPrice: 0.2 };
  const snap = {
    models: [
      { id: "gemini-4", labId: "google" },
      { id: "gemini-4-carbon", labId: "google" },
    ],
    variants: [
      { id: "gemini-4@max", modelId: "gemini-4", sourceModel: { metadata: aa } },
      { id: "gemini-4-carbon@max", modelId: "gemini-4-carbon", sourceModel: { metadata: aa } },
    ],
    benchmarks: [{ id: SUBSCRIPTION_BENCHMARK }],
    observations: [argon, carbon],
  } as unknown as Snapshot;
  const prices = subscriptionPrices(snap);
  it("quotes the share of what the lab charges today", () =>
    expect(1 / prices.get("gemini-4")!.ratio).toBeCloseTo(1.403, 2));
  it("scales a cost Artificial Analysis priced at its own list to the same tokens at the plan's price", () =>
    expect(1 / prices.get("gemini-4")!.aaCostRatio!).toBeCloseTo(2.805, 2));
  it("gives a model borrowing the subsidy the share at full list price, not the other model's discount", () => {
    expect(1 / prices.get("gemini-4-carbon")!.ratio).toBeCloseTo(2.805, 2);
    expect(prices.get("gemini-4-carbon")!.aaCostRatio).toBeUndefined();
  });
});

describe("not counting free tiers", () => {
  const mix = { cache: 0.97, input: 0.025, output: 0.005 },
    listPrice = { cached: 0.006, input: 0.3, output: 1.2 },
    blended = blendedApiPrice(listPrice, mix);
  const plan = (name: string, feeUsd: number, x: number) => ({
    plan: name,
    feeUsd,
    usdPerMtok: blended / x,
    confidence: "high",
  });
  const paid = {
    plan: "Mistral Vibe Pro",
    feeUsd: 14.99,
    confidence: "medium",
    mix,
    listPrice,
    value: blended / 21,
    plans: [plan("Mistral Vibe Pro", 14.99, 21), plan("OpenCode Go", 10, 10), plan("OpenCode Go Plus", 40, 5)],
  };
  const row = (variantId: string, details: Record<string, unknown>) => ({
    benchmarkId: SUBSCRIPTION_BENCHMARK,
    variantId,
    value: 0,
    details,
  });
  const free = { plan: "OpenCode Zen free tier", feeUsd: 0, confidence: "high", ratio: 0, free: true, plans: [] };
  const snap = {
    models: [
      { id: "flash", labId: "deepseek" },
      { id: "lonely", labId: "other" },
      { id: "sibling", labId: "deepseek" },
    ],
    variants: [
      { id: "flash@max", modelId: "flash" },
      { id: "lonely@max", modelId: "lonely" },
      { id: "sibling@max", modelId: "sibling" },
    ],
    benchmarks: [{ id: SUBSCRIPTION_BENCHMARK }],
    observations: [
      row("flash@max", { ...free, paid }),
      row("lonely@max", free),
      {
        benchmarkId: SUBSCRIPTION_BENCHMARK,
        variantId: "sibling@max",
        value: blended / 10,
        details: {
          ...paid,
          plan: "OpenCode Go",
          plans: [plan("OpenCode Go", 10, 10), plan("OpenCode Go Plus", 40, 5)],
        },
      },
    ],
  } as unknown as Snapshot;
  it("costs nothing by default", () =>
    expect(subscriptionPrices(snap).get("flash")).toMatchObject({ ratio: 0, plan: "OpenCode Zen free tier" }));
  it("uses the model's paid plan when free tiers are off", () => {
    const p = subscriptionPrices(snap, {}, { free: false }).get("flash")!;
    expect(p.plan).toBe("Mistral Vibe Pro");
    expect(1 / p.ratio).toBeCloseTo(21, 6);
  });
  it("leaves a model with no paid plan to API price", () =>
    expect(subscriptionPrices(snap, {}, { free: false }).has("lonely")).toBe(false));
  it("counts a rate-limited free tier only when asked", () => {
    const limited = {
      ...snap,
      observations: snap.observations.map((o) =>
        o.variantId === "flash@max"
          ? { ...o, details: { ...(o.details as object), plan: "OpenRouter free tier", limited: true } }
          : o,
      ),
    } as Snapshot;
    expect(subscriptionPrices(limited).get("flash")!.plan).toBe("Mistral Vibe Pro");
    expect(subscriptionPrices(limited, {}, { free: "limited" }).get("flash")).toMatchObject({
      ratio: 0,
      plan: "OpenRouter free tier",
    });
  });
  it("lets a plan picked for the lab beat the free tier, which is the question being asked", () => {
    const p = subscriptionPrices(snap, { deepseek: "OpenCode Go" }).get("flash")!;
    expect(p.plan).toBe("OpenCode Go");
    expect(1 / p.ratio).toBeCloseTo(10, 6);
    expect(subscriptionPrices(snap, { deepseek: "Some Other Plan" }).get("flash")!.ratio).toBe(0);
  });
  it("lists a free model's paid plans in the picker", () => {
    expect(
      subscriptionPlanOptions(snap)
        .find((l) => l.labId === "deepseek")!
        .plans.map((p) => p.plan),
    ).toEqual(expect.arrayContaining(["Mistral Vibe Pro", "OpenCode Go", "OpenCode Go Plus"]));
  });
  it("round-trips through a link, and an unset config counts free tiers", () => {
    const base = decodeIndex("Test|a:100", "t")!;
    expect(base.freeTiers).toBeUndefined();
    expect(encodeIndex(base)).not.toContain("free=");
    expect(decodeIndex(encodeIndex({ ...base, freeTiers: false }), "t")!.freeTiers).toBe(false);
  });
});

describe("time-of-day plan options", () => {
  // GLM Coding: Real API Pricing measures each plan off-peak (闲时), mixed (中间值) and peak (忙时), named in Chinese; MiMo Token Plan as Day
  // and Night (0.8x). The scraper defaults each model to its median plan's off-peak row; here the row is already that.
  const glm = (tier: string, fee: number, off: number) => [
    { plan: `GLM Coding ${tier} 闲时`, feeUsd: fee, usdPerMtok: off, confidence: "high" },
    { plan: `GLM Coding ${tier} 中间值`, feeUsd: fee, usdPerMtok: (off * 4) / 3, confidence: "high" },
    { plan: `GLM Coding ${tier} 忙时`, feeUsd: fee, usdPerMtok: off * 2, confidence: "high" },
  ];
  const glmPlans = [...glm("Pro (新客 ¥538)", 79.37, 0.032106088), ...glm("Max (老客 ¥469)", 69.19, 0.011992946)];
  const mimoPlans = [
    { plan: "MiMo Token Plan Max (Day)", feeUsd: 100, usdPerMtok: 0.01576, confidence: "medium" },
    { plan: "MiMo Token Plan Max (Night 0.8x)", feeUsd: 100, usdPerMtok: 0.01261, confidence: "medium" },
  ];
  const list = { cached: 0.14, input: 1.4, output: 4.4 };
  function peakSnap(): Snapshot {
    const s = snap();
    s.models = [
      ...s.models,
      { id: "glm", name: "GLM", labId: "zhipu", kind: "llm", reasoning: true, aliases: [], releaseDate: "2026-09-01" },
      {
        id: "mimo",
        name: "MiMo",
        labId: "xiaomi",
        kind: "llm",
        reasoning: true,
        aliases: [],
        releaseDate: "2026-09-01",
      },
    ] as Snapshot["models"];
    s.variants = [
      ...s.variants,
      { id: "glm@max", modelId: "glm", effort: "max" },
      { id: "mimo@max", modelId: "mimo", effort: "max" },
    ] as Snapshot["variants"];
    const o = (benchmarkId: string, variantId: string, value: number, details?: Record<string, unknown>) => ({
      benchmarkId,
      variantId,
      value,
      observedAt: "",
      sourceUrl: "",
      details,
    });
    s.observations = [
      ...s.observations,
      o("swe", "glm@max", 72),
      o("swe", "mimo@max", 65),
      o("aa-cost-per-task-index", "glm@max", 3),
      o("aa-cost-per-task-index", "mimo@max", 2),
      o(
        SUBSCRIPTION_BENCHMARK,
        "glm@max",
        0.032106088,
        plan("GLM Coding Pro (新客 ¥538) 闲时", { feeUsd: 79.37, listPrice: list, plans: glmPlans }),
      ),
      o(
        SUBSCRIPTION_BENCHMARK,
        "mimo@max",
        0.01261,
        plan("MiMo Token Plan Max (Night 0.8x)", { feeUsd: 100, listPrice: list, plans: mimoPlans }),
      ),
    ];
    return s;
  }
  const api = blendedApiPrice(list, standard);

  it("names each rate as its own plan, and reads the old names", () => {
    expect(planDisplayName("GLM Coding Pro (新客 ¥538) 闲时")).toBe("GLM Coding Pro ¥538 (off-peak)");
    expect(planDisplayName("GLM Coding Lite (老客 ¥49), 忙时")).toBe(
      "GLM Coding Lite ¥49, existing subscribers (peak)",
    );
    expect(planDisplayName("GLM Coding Max (新客 ¥1078) 中间值")).toBe("GLM Coding Max ¥1078 (mixed)");
    expect(planDisplayName("Step Plan Max (老客 ¥699) 闲时")).toBe(
      "Step Plan Max ¥699, existing subscribers (off-peak)",
    );
    expect([planDisplayName("Step Plan Pro (¥199) 忙时"), planDisplayName("Step Plan Pro (¥199)")]).toEqual([
      "Step Plan Pro ¥199 (peak)",
      "Step Plan Pro ¥199",
    ]);
    expect(planDisplayName("MiMo Token Plan Max (Day)")).toBe("MiMo Token Plan Max (peak)");
    expect(planDisplayName("MiMo Token Plan Max (Night 0.8x)")).toBe("MiMo Token Plan Max (off-peak)");
    for (const p of ["Claude Ultra", "ChatGPT Pro 10x", "Google AI Pro", "Cursor Ultra (Day)"])
      expect(planDisplayName(p)).toBe(p);
    expect(currentPlanName("GLM Coding Pro (新客 ¥538) 闲时")).toBe("GLM Coding Pro ¥538 (off-peak)");
    expect(peakKind("GLM Coding Pro ¥538 (peak)")).toEqual({ base: "GLM Coding Pro ¥538", kind: "peak" });
    expect(peakKind("Claude Ultra")).toBeUndefined();
    expect(offPeakOf("MiMo Token Plan Max (Day)", mimoPlans)?.plan).toBe("MiMo Token Plan Max (Night 0.8x)");
    expect(offPeakOf("GLM Coding Pro (新客 ¥538) 闲时", glmPlans)).toBeUndefined();
  });
  it("keeps the default exactly: GLM on Pro's off-peak row, MiMo on Max's off-peak row, every other model untouched", () => {
    const def = subscriptionPrices(peakSnap());
    expect(def.get("glm")).toEqual({
      ratio: 0.032106088 / api,
      plan: "GLM Coding Pro ¥538 (off-peak)",
      feeUsd: 79.37,
      confidence: "high",
    });
    expect(def.get("mimo")).toMatchObject({ ratio: 0.01261 / api, plan: "MiMo Token Plan Max (off-peak)" });
    const plain = subscriptionPrices(snap());
    for (const [id, p] of plain) expect(def.get(id)).toEqual(p);
  });
  it("lists every rate in the lab's plan list, with the off-peak one as the median", () => {
    const zhipu = subscriptionPlanOptions(peakSnap()).find((l) => l.labId === "zhipu")!;
    expect(zhipu.plans.map((p) => p.plan)).toEqual(
      expect.arrayContaining([
        "GLM Coding Pro ¥538 (off-peak)",
        "GLM Coding Pro ¥538 (mixed)",
        "GLM Coding Pro ¥538 (peak)",
        "GLM Coding Max ¥469, existing subscribers (peak)",
      ]),
    );
    expect(zhipu.median).toEqual([{ plan: "GLM Coding Pro ¥538 (off-peak)", models: 1 }]);
    expect(
      subscriptionPlanOptions(peakSnap())
        .find((l) => l.labId === "xiaomi")!
        .plans.map((p) => p.plan),
    ).toEqual(["MiMo Token Plan Max (off-peak)", "MiMo Token Plan Max (peak)"]);
  });
  it("prices a picked peak or mixed option, by its new name or a link's old one", () => {
    const at = (plan: string) => subscriptionPrices(peakSnap(), { zhipu: plan }).get("glm")!;
    expect(at("GLM Coding Pro ¥538 (peak)")).toMatchObject({ plan: "GLM Coding Pro ¥538 (peak)", feeUsd: 79.37 });
    expect(at("GLM Coding Pro ¥538 (peak)").ratio / at("GLM Coding Pro ¥538 (off-peak)").ratio).toBeCloseTo(2, 10);
    expect(at("GLM Coding Pro ¥538 (mixed)").ratio).toBeCloseTo((0.032106088 * 4) / 3 / api, 10);
    expect(at("GLM Coding Pro (新客 ¥538) 忙时")).toEqual(at("GLM Coding Pro ¥538 (peak)"));
    expect(subscriptionPrices(peakSnap(), { xiaomi: "MiMo Token Plan Max (peak)" }).get("mimo")).toMatchObject({
      ratio: 0.01576 / api,
      plan: "MiMo Token Plan Max (peak)",
    });
  });
  it("moves cost only, and only for the lab picked: scores, ranks and other models stay put", () => {
    const def = computeIndex(peakSnap(), base),
      peak = computeIndex(peakSnap(), { ...base, subscriptionPlans: { zhipu: "GLM Coding Pro ¥538 (peak)" } });
    const by = (r: typeof def) => Object.fromEntries(r.ranked.map((x) => [x.variant.id, x]));
    expect(peak.ranked.map((r) => [r.variant.id, r.score, r.rank])).toEqual(
      def.ranked.map((r) => [r.variant.id, r.score, r.rank]),
    );
    expect(by(peak)["glm@max"].costUsd! / by(def)["glm@max"].costUsd!).toBeCloseTo(2, 6);
    for (const id of ["a@max", "b@xhigh", "mimo@max"]) expect(by(peak)[id].costUsd).toBe(by(def)[id].costUsd);
  });
});

describe("preliminary plan figures", () => {
  const caveat = { label: "Preliminary", short: "From one user's data (@a), pending larger-scale data.", note: "n" };
  const row = {
    benchmarkId: SUBSCRIPTION_BENCHMARK,
    variantId: "q@max",
    value: 0.02,
    details: {
      plan: "Token Plan",
      feeUsd: 18,
      confidence: "preliminary",
      preliminary: caveat,
      mix: { cache: 0.9, input: 0.05, output: 0.05 },
      listPrice: { cached: 0.1, input: 1, output: 2 },
      plans: [
        { plan: "Token Plan", feeUsd: 18, usdPerMtok: 0.02, confidence: "preliminary", preliminary: caveat },
        { plan: "Other", feeUsd: 10, usdPerMtok: 0.1, confidence: "high" },
      ],
    },
  };
  const snap = {
    models: [{ id: "q", labId: "alibaba" }],
    variants: [{ id: "q@max", modelId: "q" }],
    benchmarks: [],
    observations: [row],
  } as unknown as Snapshot;
  it("carries the caveat on the preliminary plan only", () => {
    expect(subscriptionPrices(snap).get("q")!.preliminary).toEqual(caveat);
    expect(subscriptionPrices(snap, { alibaba: "Other" }).get("q")!.preliminary).toBeUndefined();
  });
});

describe("half-capped Fable plans", () => {
  it("prices them on the shared limit by default, doubles them under the Fable-only reading, and offers both", () => {
    const s = snap();
    s.observations = s.observations.map((o) =>
      o.benchmarkId === SUBSCRIPTION_BENCHMARK && o.variantId === "a@max"
        ? {
            ...o,
            details: {
              ...(o.details as object),
              plan: "Claude Max",
              plans: [{ plan: "Claude Max", usdPerMtok: 0.00419, confidence: "low", halfCap: true }],
            },
          }
        : o,
    );
    const shared = subscriptionPrices(s).get("a")!,
      own = subscriptionPrices(s, {}, { reading: "own" }).get("a")!;
    expect(shared.reading).toBe("shared");
    expect(own.reading).toBe("own");
    expect(own.ratio).toBeCloseTo(shared.ratio * 2, 10);
    expect(subscriptionPrices(s, { anthropic: "Claude Max" }, { reading: "own" }).get("a")!.ratio).toBeCloseTo(
      shared.ratio * 2,
      10,
    );
    expect(subscriptionPrices(s, {}, { reading: "own" }).get("b")!.ratio).toBe(subscriptionPrices(s).get("b")!.ratio);
    expect(planReadings(s)).toMatchObject([
      {
        modelId: "a",
        readings: [
          { id: "shared", ratio: shared.ratio },
          { id: "own", ratio: shared.ratio * 2 },
        ],
      },
    ]);
  });
});
