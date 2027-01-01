/**
 * SemiAnalysis' published plan values: a plan's whole monthly limit at API list prices, as a multiple of its fee. Adam, 2026-12-17: the plan
 * figures follow what SemiAnalysis publishes, so each entry replaces any other figure for the same plan and model. Only public posts and the
 * free part of the article belong here, never the Subscriptions Dashboard, which is for paying subscribers.
 *
 * The multiple is the plan's, whatever token mix a reader assumes (SemiAnalysis: 0.4% input, 96.6% cached, 2.6% cache writes, 0.3% output).
 * Fable is counted as SemiAnalysis does, on the half of the weekly limit it may use.
 */
import type { PlanCaveat } from "../../../src/data/subscription";

export interface PlanMeasurement {
  /** Real API Pricing's point id where it has one, so this replaces that point. */
  id: string;
  plan: string;
  feeUsd: number;
  vendor: string;
  model: string;
  display: string;
  workload: "standard" | "anthropic" | "gemini";
  list: { input: number; cached: number; output: number };
  /** API value ÷ fee. */
  multiple: number;
  /** The model may use only half of the plan's weekly limit, and `multiple` counts that half. */
  halfCap?: true;
  confidence: "high" | "medium";
  preliminary?: PlanCaveat;
  /** Who measured it, when not SemiAnalysis. */
  by?: string;
  source: string;
  checked: string;
}

const PLANS: Record<string, { plan: string; feeUsd: number; vendor: string; workload: PlanMeasurement["workload"] }> = {
  claude_pro: { plan: "Claude Pro", feeUsd: 20, vendor: "Anthropic", workload: "anthropic" },
  claude_max_5x: { plan: "Claude Max 5x", feeUsd: 100, vendor: "Anthropic", workload: "anthropic" },
  claude_max_20x: { plan: "Claude Ultra", feeUsd: 200, vendor: "Anthropic", workload: "anthropic" },
  chatgpt_plus: { plan: "ChatGPT Plus", feeUsd: 20, vendor: "OpenAI", workload: "standard" },
  chatgpt_pro_10x: { plan: "ChatGPT Pro 10x", feeUsd: 100, vendor: "OpenAI", workload: "standard" },
  chatgpt_pro_20x: { plan: "ChatGPT Pro 20x", feeUsd: 200, vendor: "OpenAI", workload: "standard" },
  chatgpt_pro_500: { plan: "ChatGPT Pro 500", feeUsd: 500, vendor: "OpenAI", workload: "standard" },
  google_ai_pro_us: { plan: "Google AI Pro", feeUsd: 19.99, vendor: "Google", workload: "gemini" },
  google_ai_ultra_5x_us: { plan: "Google AI Ultra 5x", feeUsd: 99.99, vendor: "Google", workload: "gemini" },
  google_ai_ultra_20x_us: { plan: "Google AI Ultra 20x", feeUsd: 199.99, vendor: "Google", workload: "gemini" },
  muse_code_everyday: { plan: "Muse Code Everyday", feeUsd: 5, vendor: "Meta", workload: "standard" },
  muse_code_high: { plan: "Muse Code High", feeUsd: 15, vendor: "Meta", workload: "standard" },
  muse_code_power: { plan: "Muse Code Power", feeUsd: 50, vendor: "Meta", workload: "standard" },
  kimi_plus_cn: { plan: "Kimi Plus", feeUsd: 19, vendor: "Kimi", workload: "standard" },
  kimi_pro_cn: { plan: "Kimi Pro", feeUsd: 39, vendor: "Kimi", workload: "standard" },
  kimi_max_cn: { plan: "Kimi Max", feeUsd: 99, vendor: "Kimi", workload: "standard" },
  kimi_ultra_cn: { plan: "Kimi Ultra", feeUsd: 199, vendor: "Kimi", workload: "standard" },
  // Z.ai's dollar plans. Real API Pricing measures the yuan ones, by time of day.
  glm_coding_lite_global: { plan: "GLM Coding Lite", feeUsd: 18, vendor: "Zhipu", workload: "standard" },
  glm_coding_pro_global: { plan: "GLM Coding Pro", feeUsd: 80, vendor: "Zhipu", workload: "standard" },
  glm_coding_max_global: { plan: "GLM Coding Max", feeUsd: 168, vendor: "Zhipu", workload: "standard" },
  minimax_token_plus_global: {
    plan: "MiniMax Token Plan Plus (Global)",
    feeUsd: 22,
    vendor: "MiniMax",
    workload: "standard",
  },
  minimax_token_max_global: {
    plan: "MiniMax Token Plan Max (Global)",
    feeUsd: 55,
    vendor: "MiniMax",
    workload: "standard",
  },
  minimax_token_ultra_global: {
    plan: "MiniMax Token Plan Ultra (Global)",
    feeUsd: 132,
    vendor: "MiniMax",
    workload: "standard",
  },
};

const list = (cached: number, input: number, output: number) => ({ cached, input, output });
const MODELS: Record<string, { display: string; list: PlanMeasurement["list"]; halfCap?: true }> = {
  "claude-fable-5.2": { display: "Claude Fable 5.2", list: list(0.2, 8, 40), halfCap: true },
  "claude-fable-5.1": { display: "Claude Fable 5.1", list: list(0.25, 10, 50), halfCap: true },
  "claude-fable-5": { display: "Claude Fable 5", list: list(1, 10, 50), halfCap: true },
  "claude-opus-5.6": { display: "Claude Opus 5.6", list: list(0.2, 4, 20) },
  "claude-opus-5.5": { display: "Claude Opus 5.5", list: list(0.2, 4, 20) },
  "claude-opus-5": { display: "Claude Opus 5", list: list(0.5, 5, 25) },
  "claude-sonnet-5.6": { display: "Claude Sonnet 5.6", list: list(0.1, 2, 10) },
  "claude-sonnet-5.5": { display: "Claude Sonnet 5.5", list: list(0.1, 2, 10) },
  "claude-haiku-5.5": { display: "Claude Haiku 5.5", list: list(0.01, 0.1, 0.5) },
  "gpt-6.3-astra": { display: "GPT 6.3 Astra", list: list(0.4, 8, 40) },
  "gpt-6.2-astra": { display: "GPT 6.2 Astra", list: list(0.4, 8, 40) },
  "gpt-6.2-sol": { display: "GPT 6.2 Sol", list: list(0.1, 2, 10) },
  "gpt-6-astra": { display: "GPT 6 Astra", list: list(1, 10, 50) },
  "gpt-6.1-sol": { display: "GPT 6.1 Sol", list: list(0.1, 2, 10) },
  "gpt-6-sol": { display: "GPT 6 Sol", list: list(0.2, 2, 10) },
  "gemini-4-neon": { display: "Gemini 4 Neon", list: list(0.15, 3, 15) },
  "gemini-4-hydrogen": { display: "Gemini 4 Hydrogen", list: list(0.075, 1.5, 7.5) },
  "gemini-4-helium": { display: "Gemini 4 Helium", list: list(0.075, 1.5, 7.5) },
  "gemini-4-carbon": { display: "Gemini 4 Carbon", list: list(0.2, 4, 20) },
  "muse-wonder": { display: "Muse Wonder", list: list(0.2, 4, 20) },
  "kimi-k3.1": { display: "Kimi K3.1 Pro", list: list(0.2, 2, 10) },
  "kimi-k3": { display: "Kimi K3", list: list(0.3, 3, 15) },
  "glm-5.4": { display: "GLM 5.4", list: list(0.26, 1.4, 4.4) },
  "glm-5.3": { display: "GLM 5.3", list: list(0.26, 1.4, 4.4) },
  "glm-5.3-flash": { display: "GLM 5.3 Flash", list: list(0.03, 0.15, 0.5) },
  "minimax-m3": { display: "MiniMax M3", list: list(0.06, 0.3, 1.2) },
};

type Table = {
  source: string;
  checked: string;
  confidence?: "medium";
  preliminary?: PlanCaveat;
  models: Record<string, Record<string, number>>;
};

const DECEMBER = { source: "https://x.com/SemiAnalysis_/status/2128294233232585031", checked: "2026-12-03" };
const ASTRA_63 = { source: "https://x.com/SemiAnalysis_/status/2132309660434571639", checked: "2026-12-14" };
const HELIUM = { source: "https://x.com/SemiAnalysis_/status/2134000809830412641", checked: "2026-12-21" };
const OPUS_56 = { source: "https://x.com/SemiAnalysis_/status/2135903620822401129", checked: "2026-12-26" };
const ARTICLE = {
  source: "https://newsletter.semianalysis.com/p/anthropic-subscriptions-offer-5x",
  checked: "2026-10-05",
};
/** GPT-6.3 Astra's $10,474 on Pro 200 over GPT-6.2 Astra's $3,538. */
const ASTRA_63_GAIN = 10474 / 3538;

/** Each plan and model appears once, at its newest figure. */
const TABLES: Table[] = [
  {
    // Z.ai's own credit table at the off-peak rate, the way GLM 5.3's published figures below work out.
    source: "https://docs.z.ai/devpack/overview",
    checked: "2026-12-31",
    confidence: "medium",
    models: {
      "glm-5.4": { glm_coding_lite_global: 11.8, glm_coding_pro_global: 15.9, glm_coding_max_global: 17.7 },
    },
    preliminary: {
      label: "Estimated",
      short:
        "Worked out from Z.ai's credit rates at off-peak hours. Peak hours, 14:00 to 18:00 Singapore time on weekdays, give half.",
      note: "The weekly credits on each plan, spent at Z.ai's rates for GLM 5.4 and priced at its API list price. The same sum gives SemiAnalysis' figures for GLM 5.3.",
      source: "https://docs.z.ai/devpack/overview",
    },
  },
  { ...ASTRA_63, models: { "gpt-6.3-astra": { chatgpt_pro_20x: 52.4 } } },
  {
    ...ASTRA_63,
    confidence: "medium",
    models: { "gpt-6.3-astra": { chatgpt_pro_10x: 17.6 * ASTRA_63_GAIN, chatgpt_pro_500: 16.7 * ASTRA_63_GAIN } },
    preliminary: {
      label: "Estimated",
      short:
        "SemiAnalysis measured GPT-6.3 Astra on ChatGPT Pro 20x. This plan is its GPT-6.2 Astra figure here, raised by as much.",
      note: "On Pro 20x GPT-6.3 Astra gave $10,474 of API value a month against $3,538 for GPT-6.2 Astra, in line with the 3x OpenAI states for every paid plan.",
      source: ASTRA_63.source,
    },
  },
  {
    ...DECEMBER,
    models: {
      "claude-opus-5.5": { claude_pro: 58.9, claude_max_5x: 57.3, claude_max_20x: 58.6 },
      "claude-fable-5.2": { claude_max_5x: 12.3, claude_max_20x: 12.3 },
      "claude-sonnet-5.5": { claude_pro: 41.9, claude_max_5x: 42.1, claude_max_20x: 42.7 },
      "claude-haiku-5.5": { claude_pro: 46.7, claude_max_5x: 38.4 },
      "gemini-4-neon": { google_ai_pro_us: 26.1, google_ai_ultra_5x_us: 26.1, google_ai_ultra_20x_us: 52.2 },
      "gemini-4-hydrogen": { google_ai_pro_us: 26.1, google_ai_ultra_5x_us: 26.1, google_ai_ultra_20x_us: 52.2 },
      "gemini-4-carbon": { google_ai_pro_us: 8.7, google_ai_ultra_5x_us: 8.7, google_ai_ultra_20x_us: 17.4 },
      "gpt-6.2-sol": { chatgpt_plus: 9.3, chatgpt_pro_10x: 21.8, chatgpt_pro_20x: 22.4, chatgpt_pro_500: 22.4 },
      "gpt-6.2-astra": { chatgpt_pro_10x: 17.6, chatgpt_pro_20x: 17.7, chatgpt_pro_500: 16.7 },
      "muse-wonder": { muse_code_everyday: 5.1, muse_code_high: 8.1, muse_code_power: 10.1 },
      "kimi-k3.1": { kimi_plus_cn: 2.4, kimi_pro_cn: 5.3, kimi_max_cn: 6.6, kimi_ultra_cn: 6.5 },
    },
  },
  {
    ...DECEMBER,
    confidence: "medium",
    models: { "claude-haiku-5.5": { claude_max_20x: 38.4 } },
    preliminary: {
      label: "Estimated",
      short: "SemiAnalysis leaves Haiku 5.5 on Claude Ultra blank. This is its Claude Max figure.",
      note: "Opus 5.5 and Sonnet 5.5 give about the same value per dollar on both plans.",
      source: DECEMBER.source,
    },
  },
  // Opus 5.6: $1,163, $5,841 and $11,463 a month of API value on Pro, Max and Ultra. SemiAnalysis also measured the holiday doubling, a full 2x
  // (Ultra $22,926); that is a promotion (scripts/scrape/plan-resets.ts), so it is not in these figures.
  {
    ...OPUS_56,
    models: { "claude-opus-5.6": { claude_pro: 1163 / 20, claude_max_5x: 5841 / 100, claude_max_20x: 11463 / 200 } },
  },
  // Sonnet 5.6 launched at Sonnet 5.5's API prices with no published figure: 5.5's stand in until SemiAnalysis posts its own.
  {
    ...DECEMBER,
    checked: "2026-12-26",
    confidence: "medium",
    models: { "claude-sonnet-5.6": { claude_pro: 41.9, claude_max_5x: 42.1, claude_max_20x: 42.7 } },
    preliminary: {
      label: "Estimated",
      short: "Not measured on a plan yet. These are SemiAnalysis' figures for Sonnet 5.5.",
      note: "It has the same API price as Sonnet 5.5. On Opus, where SemiAnalysis measured both, 5.6 came within 3% of 5.5 on every plan.",
      source: DECEMBER.source,
    },
  },
  // Gemini 4 Helium: $521, $2,608 and $10,416 a month of API value on AI Pro, Ultra 5x and Ultra 20x, measured on launch day.
  {
    ...HELIUM,
    models: {
      "gemini-4-helium": {
        google_ai_pro_us: 521 / 20,
        google_ai_ultra_5x_us: 2608 / 100,
        google_ai_ultra_20x_us: 10416 / 200,
      },
    },
  },
  {
    ...ARTICLE,
    models: {
      "claude-opus-5": { claude_pro: 1437 / 20, claude_max_5x: 8770 / 100, claude_max_20x: 17275 / 200 },
      "claude-fable-5.1": { claude_max_5x: 12.7, claude_max_20x: 12.4 },
      "claude-fable-5": { claude_max_5x: 2350 / 100, claude_max_20x: 4713 / 200 },
      // Pro 200 from before its 29 September cut, which OpenAI canceled.
      "gpt-6-astra": { chatgpt_plus: 8.1, chatgpt_pro_20x: 5734 / 200 },
      "gpt-6-sol": { chatgpt_plus: 262 / 20, chatgpt_pro_20x: 5904 / 200 },
      "gpt-6.1-sol": { chatgpt_plus: 10.6 },
      "kimi-k3": { kimi_plus_cn: 2.5, kimi_pro_cn: 5.4, kimi_max_cn: 6.5, kimi_ultra_cn: 6.7 },
      "glm-5.3": { glm_coding_lite_global: 7.7, glm_coding_pro_global: 10.4, glm_coding_max_global: 11.6 },
      "glm-5.3-flash": { glm_coding_lite_global: 1.3, glm_coding_pro_global: 1.8, glm_coding_max_global: 2 },
      "minimax-m3": {
        minimax_token_plus_global: 19.4,
        minimax_token_max_global: 23.7,
        minimax_token_ultra_global: 23.4,
      },
    },
  },
  {
    // OpenAI doubled Pro 100 and Pro 500 on 29 October, after the article, and gave Pro 200 back the half it had cut.
    ...ARTICLE,
    confidence: "medium",
    models: {
      "gpt-6-astra": { chatgpt_pro_10x: (2 * 1322) / 100, chatgpt_pro_500: (2 * 6955) / 500 },
      "gpt-6-sol": { chatgpt_pro_10x: (2 * 1482) / 100, chatgpt_pro_500: (2 * 7352) / 500 },
      "gpt-6.1-sol": {
        chatgpt_pro_10x: (2 * 1055) / 100,
        chatgpt_pro_20x: (2 * 2084) / 200,
        chatgpt_pro_500: (2 * 5386) / 500,
      },
    },
  },
];

export const PLAN_MEASUREMENTS: PlanMeasurement[] = TABLES.flatMap(
  ({ models, source, checked, confidence = "high" as const, preliminary }) =>
    Object.entries(models).flatMap(([model, plans]) =>
      Object.entries(plans).map(([planId, multiple]) => ({
        id: `${planId}::${model}`,
        ...PLANS[planId],
        model,
        ...MODELS[model],
        multiple,
        confidence,
        ...(preliminary ? { preliminary } : {}),
        source,
        checked,
      })),
    ),
);
