import { EFFORT_WORDS, normalizeLabel } from "../../src/data/normalize";

/**
 * How a new model gets filed under an old one without anyone seeing: a family rule matches "SWE-2" and ignores the "Flash" after it.
 * A row can then land on the base model's row, where the build's keep-first dedupe drops it (Flash's max row), or sit on the base model
 * unnoticed (Flash's low row). Both are reported here. Benchmarks that list several runs of one model have plenty of differently named
 * rows, so a report needs a tier word in the name. Old merges stay reported too, so the job records what exists as a baseline and notifies
 * only on a line it has not seen: a new label, on any model, however old its base.
 */
export interface LabeledRow {
  benchmarkId: string;
  variantId: string;
  harness?: string;
  label: string;
  value: number;
}
export interface LabelCollision {
  benchmarkId: string;
  variantId: string;
  dropped: string;
  kept: string;
}

/** Words that name a different model or tier, never an effort. "Max" and "Ultra" are efforts as often as tiers, so they say nothing. */
const TIER_WORD =
  /\b(flashx|flash|fast|turbo|lite|mini|nano|spark|instant|omni|air|plus|pro|small|large|vision|multi-agent|deep think)\b/g;
const tierWords = (label: string) =>
  new Set(
    normalizeLabel(label)
      .cleaned.replace(/\b\d+(\.\d+)?\s*[bk]\b/g, " ")
      .match(TIER_WORD) ?? [],
  );
const sameWords = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((w) => b.has(w));
const EFFORTS = new RegExp(
  `\\b(${Object.keys(EFFORT_WORDS)
    .sort((a, b) => b.length - a.length)
    .join("|")})\\b`,
  "g",
);

/** Rows the keep-first dedupe would drop where two differently tiered labels landed on one benchmark and variant with different values. */
export function labelCollisions(rows: LabeledRow[]): LabelCollision[] {
  const first = new Map<string, LabeledRow>(),
    out = new Map<string, LabelCollision>();
  for (const r of rows) {
    const k = `${r.benchmarkId}|${r.variantId}|${r.harness ?? ""}`,
      kept = first.get(k);
    if (!kept) {
      first.set(k, r);
      continue;
    }
    if (kept.value === r.value || sameWords(tierWords(kept.label), tierWords(r.label))) continue;
    out.set(`${k}|${r.label}`, {
      benchmarkId: r.benchmarkId,
      variantId: r.variantId,
      dropped: r.label,
      kept: kept.label,
    });
  }
  return [...out.values()];
}

/** Whole words only ("mini" is not in "gemini"), hyphens as spaces on both sides ("multi-agent"). */
const hasWord = (own: string, w: string) => ` ${own} `.includes(` ${w.replace(/-/g, " ")} `);

/**
 * Words a label has that its model's own id and name lack, effort words aside: "flash" for "swe-2 flash" on `swe-2`. `tier` keeps only tier
 * words, for labels already seen on a board (where settings and harness notes abound). `any` keeps every word, for a launch name the radar
 * read in a post ("Gemini 4 Hydrogen" on `gemini-4`, Gemini 4 Argon), where an element or codename is as telling as a tier.
 */
export function missingWords(
  label: string,
  model: { id: string; name: string },
  which: "tier" | "any" = "tier",
): string[] {
  const own = `${model.id} ${model.name}`.toLowerCase().replace(/-/g, " ");
  // Text in brackets is usually the source's own note: a harness, a configuration, an effort.
  const bare = label
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(EFFORTS, " ");
  if (which === "tier") return [...tierWords(bare)].filter((w) => !hasWord(own, w));
  // "qwen4" is "qwen 4" and "k3.1" is "k 3.1" on both sides. A version counts ("Mythos 5.2" on Mythos Preview); a size ("32b") does not.
  const words = (t: string) => t.replace(/([a-z])(\d)/g, "$1 $2").split(/[\s-]+/),
    mine = new Set(words(own));
  return [...new Set(words(normalizeLabel(bare).cleaned))].filter(
    (w) => /[a-z0-9]/.test(w) && !/^\d+(\.\d+)?[bkmt]$/.test(w) && !mine.has(w),
  );
}

/** Labels naming a tier their model's own name and id do not have ("swe-2 flash" on `swe-2`): the same merge, before any row collides. */
export function swallowedTiers(
  models: { id: string; name: string; aliases: string[] }[],
): { modelId: string; label: string; word: string }[] {
  return models.flatMap((m) =>
    m.aliases.flatMap((label) => {
      const [word] = missingWords(label, m);
      return word ? [{ modelId: m.id, label, word }] : [];
    }),
  );
}
