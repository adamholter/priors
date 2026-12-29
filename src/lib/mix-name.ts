import { latestAAIndex } from "../data/aa-index";
import { publishedSI, SI_NAME } from "../data/singularity";
import type { Snapshot } from "../data/types";
import type { IndexConfig } from "@/engine";
import { aaIndexMix } from "../onboarding/defaults";
import { isAAWeights } from "./default-index";
import type { FromPage } from "./url";

type Named = { benchmarks: { id: string; name: string; shortName?: string }[] };
type Weighed = Pick<IndexConfig, "weights">;
const weighed = (c: Weighed) => Object.entries(c.weights).filter(([, w]) => w > 0);

/** What a mix is called by what it holds: "AIME 2025 + CritPt", "Coding + 4 more". A copy of a published index has nothing to name it by, so it is "My mix". */
function contentName(snapshot: Named, config: IndexConfig): string {
  const on = weighed(config).sort((a, b) => b[1] - a[1]);
  if (!on.length) return "New mix";
  if (isAAWeights(config) || publishedSI(config)) return "My mix";
  const names = on.map(([id]) => {
    const b = snapshot.benchmarks.find((x) => x.id === id);
    return b ? (b.shortName ?? b.name) : id;
  });
  return (names.length <= 3 ? names.join(" + ") : `${names[0]} + ${names.length - 1} more`).slice(0, 60);
}

/** A name for a new copy of a mix, from what it holds. A name already taken gets " 2", " 3", and so on. */
export function derivedMixName(snapshot: Named, config: IndexConfig, taken: Iterable<string>): string {
  const base = contentName(snapshot, config),
    used = new Set(taken);
  let name = base;
  for (let n = 2; used.has(name); n++) name = `${base} ${n}`;
  return name;
}

/* ---------- a name and what is under it ---------- */

/** A published index's own name, as Priors writes it. */
const PUBLISHED_NAME = /^Artificial Analysis Index(?: v[\d.]+)?$/;
/** Nobody typed this name: it is a published index's, or it was made from what the mix holds. */
const unchosen = (snapshot: Named, c: IndexConfig) =>
  PUBLISHED_NAME.test(c.name) ||
  c.name === SI_NAME ||
  [c.name, c.name.replace(/ \d+$/, "")].includes(contentName(snapshot, c));

/** How much of a ranking is still there after a change, 0 to 1: the share of its weight on benchmarks that stayed, or the share of the new one's weight that was there before, whichever is less. */
function kept(was: Weighed, next: Weighed): number {
  const share = (of: Weighed, on: Weighed) => {
    const all = weighed(of),
      total = all.reduce((a, [, w]) => a + w, 0);
    return total ? all.reduce((a, [id, w]) => a + ((on.weights[id] ?? 0) > 0 ? w : 0), 0) / total : 1;
  };
  return Math.min(share(was, next), share(next, was));
}

/**
 * Whether a change puts another ranking in this one's place: a name someone chose, with less than half of what it stood for still under it.
 * The ranking then stays as it was and the new one opens beside it. (On 5 December the assistant swapped the ten evaluations of a
 * ranking called "AA-II" for six finance benchmarks and left the name: weeks later it read as Artificial Analysis with models missing.)
 */
export const replaces = (snapshot: Named, was: IndexConfig, next: IndexConfig): boolean =>
  weighed(was).length > 0 && !unchosen(snapshot, was) && kept(was, next) < 0.5;

/**
 * The changed ranking under a name that fits it. A name nobody typed follows the benchmarks. One that someone chose stays, unless
 * `swapped` says another ranking took its place. Other weights on the same benchmarks are the same ranking.
 */
export function renamed(
  snapshot: Named,
  was: IndexConfig,
  next: IndexConfig,
  taken: Iterable<string>,
  swapped = false,
): IndexConfig {
  if (next.name !== was.name || kept(was, next) === 1 || !(swapped || unchosen(snapshot, was))) return next;
  return {
    ...next,
    name: derivedMixName(
      snapshot,
      next,
      [...taken].filter((n) => n !== was.name),
    ),
  };
}

/** A name that says the ranking is Artificial Analysis' index: "AA-II", "AA Index", "Artificial Analysis Index v5.0.2 copy". "AA-Coding" is a part of it and says so. */
const SAYS_AA =
  /^(?:the\s+)?(?:aa|artificial\s+analysis)(?:[\s-]*(?:ii|(?:intelligence[\s-]*)?index|intelligence))?(?:\s+v?\d+(?:\.\d+)*)?(?:\s+copy)?(?:\s+\d+)?$/i;
/** Whether a ranking goes by Artificial Analysis' name with less than half of its weight on what Artificial Analysis runs. */
export function wronglyAA(c: IndexConfig): boolean {
  const on = weighed(c),
    total = on.reduce((a, [, w]) => a + w, 0);
  return (
    total > 0 &&
    SAYS_AA.test(c.name.trim()) &&
    on.reduce((a, [id, w]) => a + (id.startsWith("aa-") ? w : 0), 0) < total / 2
  );
}

/**
 * Rankings under Artificial Analysis' name that hold something else, put right. The mix stays, named for what it holds. Where it was one
 * of the visitor's own (`restore`) and they had typed the name, the index is back under it, with the same models and chart settings.
 * Everything else is returned as it came.
 */
export function withHonestAA(snapshot: Pick<Snapshot, "benchmarks">, list: FromPage[], restore: boolean): FromPage[] {
  if (!list.some(wronglyAA)) return list;
  const names = new Set(list.map((i) => i.name)),
    index = latestAAIndex(snapshot);
  return list.flatMap((i) => {
    if (!wronglyAA(i)) return [i];
    const mix = { ...i, name: derivedMixName(snapshot, i, names) };
    names.add(mix.name);
    if (!restore || !index || PUBLISHED_NAME.test(i.name)) return [mix];
    const { weights, required, cutoff, strictness, estimateMissing, effortMatching } = aaIndexMix(snapshot);
    return [
      {
        ...i,
        weights,
        required,
        cutoff,
        strictness,
        estimateMissing,
        effortMatching,
        optional: undefined,
        scoring: undefined,
        focus: undefined,
      },
      { ...mix, id: `${i.id}-mix`, page: undefined },
    ];
  });
}
