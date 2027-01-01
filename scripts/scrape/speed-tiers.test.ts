import { describe, expect, it } from "vitest";
import {
  claudeFastOutsidePlan,
  mergeTierRates,
  parseAaTiers,
  parseOpenAiPlanRates,
  parseOpenRouterTiers,
  type AaEndpoint,
  type OrEndpoint,
} from "./speed-tiers";

const aa = (label: string, slug: string, host: string, out: number, speed: number | null, err = 0): AaEndpoint => ({
  label,
  host: { slug: host },
  model: { slug },
  pricing: { price1mInputTokens: out / 5, price1mOutputTokens: out },
  performance: { outputSpeed: speed, endpointErrorRate: err },
});
const ids: Record<string, string> = { "gpt-6-1-sol": "gpt-6.1-sol", "claude-opus-5-5": "claude-opus-5.5" };

describe("Artificial Analysis tier endpoints", () => {
  const rows = parseAaTiers(
    [
      aa("GPT-6.1 Sol (max)", "gpt-6-1-sol", "openai", 10, 53.2),
      aa("GPT-6.1 Sol (max) (Fast)", "gpt-6-1-sol", "openai", 20, 77.9),
      aa("GPT-6.1 Sol (max) (Ultrafast)", "gpt-6-1-sol", "openai", 60, 230.8),
      aa("GPT-6.1 Sol (max) (Flex)", "gpt-6-1-sol", "openai", 5, 58.3, 0.074),
      aa("GPT-6.1 Sol (max)", "gpt-6-1-sol", "azure", 10, 40),
      aa("Grok 4 Fast", "grok-4-fast", "xai", 2, 100),
      aa("Unknown (max) (Fast)", "not-a-model", "openai", 20, 80),
    ],
    (s) => ids[s],
  );
  it("reads each tier against the same model's standard endpoint", () => {
    expect(rows.map((r) => [r.tier, r.priceMultiple, r.speedMultiple])).toEqual([
      ["fast", 2, 1.464],
      ["ultrafast", 6, 4.338],
      ["flex", 0.5, 1.096],
    ]);
    expect(rows[0].speedSource).toBe("Artificial Analysis, max effort");
    expect(rows[2].errorRate).toBe(0.074);
  });
  it("keeps a tier it has no speed for, priced", () => {
    const [row] = parseAaTiers(
      [
        aa("GPT-6.1 Sol (max)", "gpt-6-1-sol", "openai", 10, 53),
        aa("GPT-6.1 Sol (max) (Fast)", "gpt-6-1-sol", "openai", 20, null),
      ],
      (s) => ids[s],
    );
    expect(row).toEqual({ modelId: "gpt-6.1-sol", tier: "fast", priceMultiple: 2 });
  });
  it("matches a tier to its own effort when the table names only the release", () => {
    const now = (label: string, out: number, speed: number): AaEndpoint => ({
      ...aa(label, "", "openai", out, speed),
      model: { release: { slug: "gpt-6-1-sol" } },
    });
    expect(
      parseAaTiers(
        [now("GPT-6.1 Sol (max)", 10, 50), now("GPT-6.1 Sol (low)", 10, 200), now("GPT-6.1 Sol (max) (Fast)", 20, 75)],
        (s) => ids[s],
      ),
    ).toEqual([
      {
        modelId: "gpt-6.1-sol",
        tier: "fast",
        priceMultiple: 2,
        speedMultiple: 1.5,
        speedSource: "Artificial Analysis, max effort",
      },
    ]);
  });
  it("does not read a model named Fast, or another host, as a tier", () =>
    expect(rows.every((r) => r.modelId === "gpt-6.1-sol")).toBe(true));
});

describe("OpenRouter tier endpoints", () => {
  const ep = (id: string, slug: string, completion: string, requests = 5000): OrEndpoint => ({
    id,
    provider_slug: slug,
    pricing: { completion },
    stats: { throughput_request_count: requests },
  });
  const hours = (y: Record<string, number>) => ({ data: Array.from({ length: 30 }, (_, i) => ({ x: String(i), y })) });
  it("takes a ratio of first-party medians, leaving other providers out", () => {
    expect(
      parseOpenRouterTiers(
        "claude-opus-5.5",
        "anthropic",
        [ep("a", "anthropic", "0.00002"), ep("b", "anthropic/fast", "0.00004"), ep("c", "amazon-bedrock", "0.00002")],
        hours({ a: 79, b: 189, c: 500 }),
      ),
    ).toEqual([
      {
        modelId: "claude-opus-5.5",
        tier: "fast",
        priceMultiple: 2,
        speedMultiple: 2.392,
        speedSource: "OpenRouter, real traffic",
      },
    ]);
  });
  it("leaves speed out on thin traffic, and when a Fast reads slower than standard", () => {
    const thin = parseOpenRouterTiers(
      "m",
      "openai",
      [ep("a", "openai", "0.00001"), ep("b", "openai/fast", "0.00002", 40)],
      hours({ a: 50, b: 70 }),
    );
    const slower = parseOpenRouterTiers(
      "m",
      "openai",
      [ep("a", "openai", "0.00001"), ep("b", "openai/fast", "0.00002")],
      hours({ a: 50, b: 40 }),
    );
    for (const rows of [thin, slower]) expect(rows).toEqual([{ modelId: "m", tier: "fast", priceMultiple: 2 }]);
  });
  it("keeps a slower Flex, which is what Flex is", () => {
    expect(
      parseOpenRouterTiers(
        "m",
        "openai",
        [ep("a", "openai", "0.00001"), ep("b", "openai/flex", "0.000005")],
        hours({ a: 50, b: 40 }),
      )[0].speedMultiple,
    ).toBe(0.8);
  });
});

describe("merging sources", () => {
  it("prefers Artificial Analysis, and fills a missing speed from OpenRouter", () => {
    const merged = mergeTierRates(
      [
        { modelId: "a", tier: "fast", priceMultiple: 2, speedMultiple: 1.5, speedSource: "AA" },
        { modelId: "b", tier: "fast", priceMultiple: 2 },
      ],
      [
        { modelId: "a", tier: "fast", priceMultiple: 2, speedMultiple: 9, speedSource: "OR" },
        { modelId: "b", tier: "fast", priceMultiple: 2, speedMultiple: 3, speedSource: "OR" },
        { modelId: "c", tier: "flex", priceMultiple: 0.5 },
      ],
    );
    expect(merged.map((r) => [r.modelId, r.speedMultiple, r.speedSource])).toEqual([
      ["a", 1.5, "AA"],
      ["b", 3, "OR"],
      ["c", undefined, undefined],
    ]);
  });
  it("never sells Fast at the standard price: OpenRouter's price stands, or the tier is left out", () => {
    const flat = (modelId: string) => ({
      modelId,
      tier: "fast" as const,
      priceMultiple: 1,
      speedMultiple: 2.9,
      speedSource: "AA",
    });
    expect(
      mergeTierRates(
        [flat("a"), flat("b")],
        [{ modelId: "a", tier: "fast", priceMultiple: 2, speedMultiple: 2.4, speedSource: "OR" }],
      ),
    ).toEqual([{ ...flat("a"), priceMultiple: 2 }]);
  });
});

describe("plan rates", () => {
  // As the pages read on January 1, 2027.
  const pricing = `## Speed multipliers

<ContentSwitcher options={[
    { label: "Fast", value: "fast" },
    { label: "Ultrafast", value: "ultrafast" },
  ]}
>

Fast


On ChatGPT Business, Fast uses the Standard rate through December 31, 2026.

| Model                            | Included usage | Credits / PAYG |
| -------------------------------- | -------------- | -------------- |
| GPT-6.3 Astra                    | 2x             | 2x             |
| GPT-6.2 Astra<br />GPT-6.2 Sol   | 2x             | 2x             |
| GPT-6 Sol<br />GPT-6 Luna        | 2.5x           | 2x             |
| GPT-6.2 Unheardof                | 4x             | 2x             |


Ultrafast


| Model                          | Included usage | Credits / PAYG |
| ------------------------------ | -------------- | -------------- |
| GPT-6.2 Astra<br />GPT-6.2 Sol | 6x             | 3x\\* / 6x      |
| GPT-6.1 Sol                    | 8x             | 6x             |

## Token rates

| GPT-6.1 Terra | 9x | 9x |`;
  const speed = `- **Pro.** On Pro $200, Ultrafast is available only with GPT-6.2 Sol in Codex.
  On Pro $500, both models are available. Ultrafast uses your included
  allowance first, then any available credits.`;
  it("reads each model's included usage, and the plans with Ultrafast", () => {
    expect(
      parseOpenAiPlanRates(pricing, speed).map((r) => [r.modelId, r.tier, r.usageMultiple, r.plan, r.higherPlans]),
    ).toEqual([
      ["gpt-6.3-astra", "fast", 2, undefined, undefined],
      ["gpt-6.2-astra", "fast", 2, undefined, undefined],
      ["gpt-6.2-sol", "fast", 2, undefined, undefined],
      ["gpt-6-sol", "fast", 2.5, undefined, undefined],
      ["gpt-6-luna", "fast", 2.5, undefined, undefined],
      ["gpt-6.2-astra", "ultrafast", 6, "ChatGPT Pro 500", undefined],
      ["gpt-6.2-sol", "ultrafast", 6, "ChatGPT Pro 20x", ["ChatGPT Pro 500"]],
      ["gpt-6.1-sol", "ultrafast", 8, "ChatGPT Pro 500", undefined],
    ]);
  });
  it("throws when a page stops saying them, so the last ones are kept", () => {
    expect(() => parseOpenAiPlanRates("Fast mode is great.", speed)).toThrow(/page changed/);
    expect(() => parseOpenAiPlanRates(pricing.replace("\nUltrafast\n", "\n"), speed)).toThrow(/Ultrafast/);
    expect(() => parseOpenAiPlanRates(pricing.replaceAll("Included usage", "Usage"), speed)).toThrow(/page changed/);
    expect(() => parseOpenAiPlanRates(pricing, speed.replace("Pro $200", "Pro"))).toThrow(/Pro plans/);
    expect(() => parseOpenAiPlanRates(pricing, speed.replace("Pro $500", "Pro"))).toThrow(/Pro plans/);
  });
  it("sees whether Anthropic still bills Fast outside the plan", () => {
    expect(
      claudeFastOutsidePlan(
        "fast mode is available via usage credits only and not\nincluded in the subscription rate limits.",
      ),
    ).toBe(true);
    expect(claudeFastOutsidePlan("fast mode is included in your plan.")).toBe(false);
  });
});
