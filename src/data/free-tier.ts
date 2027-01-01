import type { Model, Observation, Snapshot } from "./types";
import { SUBSCRIPTION_BENCHMARK } from "./subscription";

/**
 * Models a provider currently serves at no charge. They price at ratio 0 in the subscription cost
 * view, so the index does not keep charging for a model that is free today. Three live lists feed it:
 * OpenCode Zen (`-free` model ids), OpenRouter (`:free` variants) and the Gemini API's free tier (Google's
 * pricing page). The lists are noisy, so an entry only counts when it names a model the index already ranks
 * as an LLM, by exact name.
 *
 * Two kinds. A generous tier (OpenCode Zen) is real working volume and counts by default. A rate-limited one
 * (OpenRouter's `:free` variants, the Gemini API free tier: a few requests a minute, a daily cap) is too little
 * to call the model free, so it counts only when a visitor asks (Advanced → Subscription plans → Free tiers).
 * A one-time trial credit (Cerebras: $5, 30 days, November 2026) is neither and is not read.
 */
export interface FreeTierEntry {
  provider: "opencode" | "openrouter" | "google";
  /** Rate-limited free use: counted only when a visitor includes rate-limited tiers. */
  limited?: true;
  /** The provider's id for the model. */
  slug: string;
  /** Name used to find the model in the index. */
  name: string;
  plan: string;
  source: string;
  note?: string;
}

export const OPENCODE_PLAN = "OpenCode Zen free tier";
export const OPENROUTER_PLAN = "OpenRouter free tier";
export const GOOGLE_PLAN = "Gemini API free tier";
const GOOGLE_URL = "https://aistudio.google.com/docs/pricing";
const ZEN_URL = "https://opencode.ai/docs/zen/";
const OPENROUTER_URL = "https://openrouter.ai/models?max_price=0";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Lookup key for a name or slug: lowercase alphanumerics, with no reasoning-mode suffix. */
export function freeKey(s: string): string {
  return squash(s.replace(/\((non-)?reasoning\)/gi, ""));
}

export interface ZenListing {
  id: string;
  name?: string;
}

/**
 * OpenCode Zen models whose id ends in `-free`, named by the listing's own name. The id can outlive the model behind it:
 * `hy4-flash-free` has served Hy4.1 Flash since 2026-12-24. The id only names a listing that has no name.
 * A contributor tier is free in exchange for sharing prompts, and is noted as such.
 */
export function parseZenFree(list: ZenListing[]): FreeTierEntry[] {
  const out: FreeTierEntry[] = [];
  for (const { id, name } of list) {
    if (!id.endsWith("-free")) continue;
    const contributor = id.endsWith("-contributor-free");
    const base =
      (name ?? "")
        .replace(/\s*\bfree$/i, "")
        .replace(contributor ? /\s*\bcontributor$/i : /$^/, "")
        .trim() || id.replace(/-(contributor-)?free$/, "");
    if (!base) continue;
    out.push({
      provider: "opencode",
      slug: id,
      name: base,
      plan: OPENCODE_PLAN,
      source: ZEN_URL,
      ...(contributor
        ? { note: "Free through Zen's contributor program, which shares your prompts with the lab." }
        : {}),
    });
  }
  return out;
}

export interface OpenRouterListing {
  id: string;
  name?: string;
  pricing?: Record<string, unknown>;
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
}

/** Words in an id or name that mark something other than a general chat model. */
const NOT_A_CHAT_MODEL = /safety|guard|moderat|embed|rerank|classif|whisper|transcri|image|video|audio|music|lyria/i;

/**
 * OpenRouter `:free` variants that really are free text models. OpenRouter prices some image, audio
 * and router entries at 0 in odd ways, so the output must be text only, every price must be zero,
 * and routers and moderation or embedding models are dropped.
 */
export function parseOpenRouterFree(list: OpenRouterListing[]): FreeTierEntry[] {
  const out: FreeTierEntry[] = [];
  for (const m of list) {
    if (!m.id.endsWith(":free") || m.id.startsWith("openrouter/")) continue;
    const outputs = m.architecture?.output_modalities;
    if (!Array.isArray(outputs) || outputs.length !== 1 || outputs[0] !== "text") continue;
    if (!(m.architecture?.input_modalities ?? []).includes("text")) continue;
    const prices = Object.values(m.pricing ?? {});
    if (!prices.length || !prices.every((p) => Number.isFinite(Number(p)) && Number(p) === 0)) continue;
    const slug = m.id.replace(/:free$/, "");
    if (NOT_A_CHAT_MODEL.test(slug)) continue;
    out.push({
      provider: "openrouter",
      slug: m.id,
      name: slug.split("/").pop()!,
      plan: OPENROUTER_PLAN,
      source: OPENROUTER_URL,
      limited: true,
      note: "Rate-limited: 20 requests a minute and a daily cap.",
    });
  }
  return out;
}

/** Google's pricing page sections that are not chat models. */
const NOT_A_GEMINI_CHAT =
  /live|tts|transcribe|image|banana|embedding|robotics|lyria|decision|native-audio|veo|imagen|omni/i;

/**
 * Models whose Gemini API free tier is "Free of charge" for both input and output on the Standard tab of Google's pricing page
 * (aistudio.google.com/docs/pricing, Markdoc: `## <Name> {% id="<model id>" %}`, then tables of `* <cell>` rows).
 */
export function parseGoogleFree(page: string): FreeTierEntry[] {
  const text = page.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const out: FreeTierEntry[] = [];
  for (const section of text.split(/\n## /).slice(1)) {
    const head = section.match(/^([^{\n]+?)\s*\{% id="([^"]+)" %\}/);
    if (!head || NOT_A_GEMINI_CHAT.test(head[2])) continue;
    const standard = section.split(/\{% tab title="(?!Standard)/)[0];
    const cell = (row: string) => standard.match(new RegExp(`\\* ${row}[^\\n]*\\n\\s*\\* ([^\\n]+)`))?.[1].trim();
    if (cell("Input price") !== "Free of charge" || cell("Output price") !== "Free of charge") continue;
    out.push({
      provider: "google",
      slug: head[2],
      name: head[1].replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim(),
      plan: GOOGLE_PLAN,
      source: GOOGLE_URL,
      limited: true,
      note: "Rate-limited, and Google may use the prompts to improve its products.",
    });
  }
  return out;
}

const isLlm = (m: Model) => !m.kind || m.kind === "llm";

/** The ranked models a free entry names. An entry matches by exact key against a model's name or id, ignoring a leading `aa-`. */
export function modelsForFree(entry: FreeTierEntry, models: Model[]): Model[] {
  const key = freeKey(entry.name);
  if (!key) return [];
  const exact = models.filter(
    (m) => isLlm(m) && (freeKey(m.name) === key || freeKey(m.id.replace(/^aa-/, "")) === key),
  );
  // A provider id without a date serves the lab's latest revision: "deepseek-v4.1-flash-free" is DeepSeek V4.1 Flash 1017
  // once that update ships. Revisions are the same name plus a month-day stamp; the newest one takes the listing.
  const revisions = exact.length
    ? models.filter(
        (m) =>
          isLlm(m) &&
          exact.some((e) => new RegExp(`^${e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (\\d{4})$`).test(m.name)),
      )
    : [];
  if (!revisions.length) return exact;
  const stamp = (m: Model) => Number(m.name.match(/(\d{4})$/)![1]);
  return [revisions.sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") || stamp(b) - stamp(a))[0]];
}

/** Adds a ratio 0 subscription row for every ranked model that is free, replacing any computed one. Returns the model ids made free. */
export function applyFreeTiers(snapshot: Snapshot, entries: FreeTierEntry[], date: string): string[] {
  const free = new Map<string, FreeTierEntry[]>();
  for (const e of entries)
    for (const m of modelsForFree(e, snapshot.models)) (free.get(m.id) ?? free.set(m.id, []).get(m.id)!).push(e);
  if (!free.size) return [];
  const variantsOf = (modelId: string) => snapshot.variants.filter((v) => v.modelId === modelId);
  const variantModel = new Map(snapshot.variants.map((v) => [v.id, v.modelId]));
  const ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
  const kept = snapshot.observations.filter(
    (o) =>
      o.benchmarkId !== SUBSCRIPTION_BENCHMARK || !free.has(variantModel.get(o.variantId) ?? o.variantId.split("@")[0]),
  );
  const added: Observation[] = [];
  // The paid row a model had rides along on its free one: "don't count free tiers" and a picked plan both need it.
  const paidRows = new Map(
    snapshot.observations
      .filter((o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && !(o.details as { free?: boolean } | undefined)?.free)
      .map((o) => [variantModel.get(o.variantId) ?? o.variantId.split("@")[0], o]),
  );
  for (const [modelId, es] of free) {
    const variants = variantsOf(modelId);
    if (!variants.length) continue;
    const variant = [...variants].sort((a, b) => ORDER.indexOf(b.effort) - ORDER.indexOf(a.effort))[0];
    const pick = es.find((e) => !e.limited) ?? es[0];
    const also = es.filter((e) => e !== pick).map((e) => e.plan);
    const limited = es.every((e) => e.limited);
    const note = [
      `${pick.plan}: ${pick.slug} is listed at no charge`,
      ...(also.length ? [`also free on ${also.join(", ")}`] : []),
      pick.note,
    ]
      .filter(Boolean)
      .join("; ");
    added.push({
      benchmarkId: SUBSCRIPTION_BENCHMARK,
      variantId: variant.id,
      value: 0,
      observedAt: date,
      sourceUrl: pick.source,
      note,
      details: {
        plan: pick.plan,
        feeUsd: 0,
        confidence: "high",
        ratio: 0,
        source: pick.source,
        dataDate: date,
        free: true,
        ...(limited ? { limited: true } : {}),
        plans: [],
        ...(paidRows.get(modelId)
          ? { paid: { ...paidRows.get(modelId)!.details, value: paidRows.get(modelId)!.value } }
          : {}),
      },
    });
  }
  snapshot.observations = [...kept, ...added];
  return added.map((o) => variantModel.get(o.variantId)!);
}

/** Free rows from an earlier snapshot, for when today's lists could not be fetched. Only models still in the index are kept. */
export function carriedFreeTiers(previous: Snapshot, snapshot: Snapshot): Observation[] {
  const modelIds = new Set(snapshot.models.map((m) => m.id));
  const variants = new Map(snapshot.variants.map((v) => [v.id, v.modelId]));
  return previous.observations
    .filter(
      (o) =>
        o.benchmarkId === SUBSCRIPTION_BENCHMARK &&
        (o.details as { free?: boolean } | undefined)?.free &&
        modelIds.has(variants.get(o.variantId) ?? ""),
    )
    .map((o) => ({
      ...o,
      note: o.note?.includes("carried from")
        ? o.note
        : [o.note, `carried from ${previous.date}`].filter(Boolean).join("; "),
    }));
}

/** Which free tiers price a model at nothing: generous ones (the default), those plus rate-limited ones, or none. */
export type FreeTierChoice = "generous" | "limited" | "off";
export const freeTierChoice = (value: boolean | "limited" | undefined): FreeTierChoice =>
  value === false ? "off" : value === "limited" ? "limited" : "generous";
/** The IndexConfig value for a choice: unset is the default. */
export const freeTierValue = (choice: FreeTierChoice): false | "limited" | undefined =>
  choice === "off" ? false : choice === "limited" ? "limited" : undefined;

/** What ChartSettings needs for the free-tier choice. Undefined when nothing is free today, so there is no choice to offer. */
export function freeTierSettings(
  snapshot: Snapshot,
  value: boolean | "limited" | undefined,
  onChange: (value: false | "limited" | undefined) => void,
) {
  const rows = snapshot.observations.filter(
    (o) => o.benchmarkId === SUBSCRIPTION_BENCHMARK && (o.details as { free?: boolean } | undefined)?.free,
  );
  const limited = rows.filter((o) => (o.details as { limited?: boolean }).limited).length;
  return rows.length
    ? {
        value: freeTierChoice(value),
        onChange: (c: FreeTierChoice) => onChange(freeTierValue(c)),
        generous: rows.length - limited,
        limited,
      }
    : undefined;
}
