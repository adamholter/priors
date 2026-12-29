/** Name resolution for the assistant: loose model and benchmark names to snapshot ids. */
import type { Snapshot } from "../data/types";
import { EFFORT_ORDER } from "../data/types";
import { resolveBenchmark as siteBenchmark } from "../lib/benchmark-slug";

export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .trim();
/**
 * A model by id, name or alias, then by partial name. A partial name ("Gemini", "Opus") means the
 * family's best-ranked model when `rankOf` is given (the user's ranking), else the closest name.
 */
export function resolveModel(snapshot: Snapshot, name: string, rankOf?: Map<string, number>): string | null {
  const n = norm(name);
  if (!n) return null;
  const llms = snapshot.models.filter((m) => m.kind === "llm");
  const exact =
    llms.find((m) => m.id === name) ??
    llms.find((m) => norm(m.name) === n) ??
    llms.find((m) => norm(m.id) === n) ??
    llms.find((m) => m.aliases?.some((a) => norm(a) === n));
  if (exact) return exact.id;
  const rank = (id: string) => rankOf?.get(id) ?? Infinity;
  const partial = llms
    .filter((m) => norm(m.name).includes(n) || n.includes(norm(m.name)))
    .sort(
      (a, b) => rank(a.id) - rank(b.id) || Math.abs(a.name.length - n.length) - Math.abs(b.name.length - n.length),
    )[0]?.id;
  return partial ?? closestModel(llms, name);
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const digits = (s: string) => s.replace(/[^0-9]/g, "");
const isSubsequence = (small: string, big: string) => {
  let i = 0;
  for (const c of big) if (c === small[i]) i++;
  return i === small.length;
};
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}
/**
 * A garbled name ("MiMo V6 v 2.6 Flash", from dictation) with no exact or partial match: the model whose name is
 * a few characters away. The first word (the family) must match, the model's digits must appear in order in the
 * given name (so "Opus 6" never becomes Opus 5), and the best must clearly beat the next, so it never guesses.
 */
function closestModel(models: Snapshot["models"], name: string): string | null {
  const first = name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)[0],
    given = squash(name);
  if (!first || given.length < 4) return null;
  const scored = models
    .filter((m) => squash(m.name).startsWith(first) && isSubsequence(digits(m.name), digits(name)))
    .map((m) => {
      const sq = squash(m.name);
      return { id: m.id, score: 1 - editDistance(given, sq) / Math.max(given.length, sq.length) };
    })
    .sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= 0.8 && scored[0].score - (scored[1]?.score ?? 0) >= 0.05 ? scored[0].id : null;
}

/**
 * A benchmark by id or name, then by partial name. A partial name prefers the user's mix, then the
 * name the text starts a word of ("ITBench" is not VisitBench), the shortest name without its version number, and
 * the newest version ("DeepSWE" is DeepSWE v1.1, not v1).
 */
export function resolveBenchmark(snapshot: Snapshot, name: string, inMix?: Record<string, number>): string | null {
  const n = norm(name);
  if (!n) return null;
  const b = snapshot.benchmarks;
  const exact =
    b.find((x) => x.id === name) ??
    b.find((x) => norm(x.name) === n || norm(x.shortName ?? "") === n || norm(x.id) === n);
  if (exact) return exact.id;
  // A retired Artificial Analysis index version is the latest one, as its page address is.
  const index = /^aa intelligence index( v[\d.]+)?$/.test(n) && siteBenchmark(b, n.replace(/ /g, "-"));
  if (index) return index.benchmark.id;
  const mixed = (id: string) => (inMix?.[id] ? 1 : 0);
  // One family: the same name apart from its version number.
  const stem = (x: string) =>
    norm(x)
      .replace(/\bv?\d+(\.\d+)*\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const hits = b.filter(
      (x) => norm(x.name).includes(n) || norm(x.shortName ?? "").includes(n) || norm(x.id).includes(n),
    ),
    stems = hits.map((x) => stem(x.name));
  const midWord = (x: Snapshot["benchmarks"][number]) =>
    [x.name, x.shortName ?? "", x.id].some((t) => ` ${norm(t)}`.includes(` ${n}`)) ? 0 : 1;
  return (
    hits.sort(
      (x, y) =>
        mixed(y.id) - mixed(x.id) ||
        midWord(x) - midWord(y) ||
        stem(x.name).length - stem(y.name).length ||
        stems.indexOf(stem(x.name)) - stems.indexOf(stem(y.name)) ||
        y.name.localeCompare(x.name, undefined, { numeric: true }),
    )[0]?.id ?? null
  );
}

const EFFORT_WORDS: Record<string, string> = {
  "extra high": "xhigh",
  "x-high": "xhigh",
  "x high": "xhigh",
  xhigh: "xhigh",
  maximum: "max",
  max: "max",
  high: "high",
  medium: "medium",
  med: "medium",
  low: "low",
  minimal: "minimal",
  none: "none",
  "no reasoning": "none",
  default: "default",
};

/**
 * A model name that may carry an effort ("Opus 5.5 max", "GPT-6 Sol at extra high"): the model id and,
 * when one was named and exists, the variant id. An effort the model doesn't have is reported, not guessed.
 */
export function resolveVariant(
  snapshot: Snapshot,
  name: string,
  rankOf?: Map<string, number>,
): { modelId: string; variantId?: string; missingEffort?: string } | null {
  const n = norm(name)
    .replace(/\b(at|on|reasoning|effort)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const word = Object.keys(EFFORT_WORDS)
    .sort((a, b) => b.length - a.length)
    .find((w) => new RegExp(`(^|\\s)${w}$`).test(n));
  const modelId =
    resolveModel(snapshot, word ? n.slice(0, -word.length).trim() : n, rankOf) ?? resolveModel(snapshot, name, rankOf);
  if (!modelId) return null;
  if (!word) return { modelId };
  const effort = EFFORT_WORDS[word],
    variant = snapshot.variants.find((v) => v.modelId === modelId && v.effort === effort);
  return variant ? { modelId, variantId: variant.id } : { modelId, missingEffort: effort };
}

export const EFFORTS = [...EFFORT_ORDER, "default"] as const;
/** An effort by name ("extra high", "x-high", "no reasoning"); null for a word that isn't one. */
export const resolveEffort = (word: string): string | null => {
  const n = norm(word);
  return EFFORT_WORDS[n] ?? (EFFORTS as readonly string[]).find((e) => e === n) ?? null;
};

/** Product names people use for a lab's models. */
const LAB_WORDS: Record<string, string> = {
  claude: "anthropic",
  gpt: "openai",
  chatgpt: "openai",
  codex: "openai",
  gemini: "google",
  grok: "xai",
  llama: "meta",
  muse: "meta",
  qwen: "alibaba",
  kimi: "moonshot",
  glm: "zhipu",
  mimo: "xiaomi",
};
/** A lab by name, id or product family ("Claude" means Anthropic). */
export function resolveLab(snapshot: Snapshot, name: string): string | null {
  const n = norm(name)
    .replace(/\b(models?|labs?)\b/g, "")
    .trim();
  return snapshot.labs.find((l) => l.id === n || norm(l.name) === n)?.id ?? LAB_WORDS[n] ?? null;
}
