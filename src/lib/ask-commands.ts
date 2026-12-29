import type { IndexConfig } from "@/engine";
import type { Snapshot } from "@/data/types";
import { hasSingularity, SI_ID, SI_NAME } from "@/data/singularity";
import { aaIndexMix, singularityMix } from "@/onboarding/defaults";
import { latestAAIndex } from "@/data/aa-index";
import { scoreSource } from "./default-index";
import { withLeaders } from "./leaders";
import { compactVisibility, hiddenIds, SHOW_ALL } from "./model-visibility";
import { boardNamed, exactModel, repaired } from "./ask-read";
import { boardOrder, type Catalog, type CatalogBenchmark } from "./search-catalog";
import { answerNeed, readNeed, type SearchModel } from "./search-needs";

/**
 * The things the bar does to a ranking by itself: "hide google", "only open weights", "star the cheapest above 50", "add frontiercode 30%",
 * "rank by gpqa". Each is a plain function of the mix, so it runs on the page that is open or on the data page once that has been brought up.
 */
export type Verb = "hide" | "only" | "add" | "star" | "rank" | "remove";
export interface CommandPage {
  snapshot: Snapshot;
  pool: string[];
  autoHidden: string[];
}
export interface Command {
  key: string;
  verb: Verb;
  /** "Hide Google", said whole. */ label: string;
  /** What it says once done: "Hid Google". */ done: string;
  labId?: string;
  models?: string[];
  meta?: string;
  change: (page: CommandPage) => (c: IndexConfig) => IndexConfig;
}

const VERBS: [Verb, RegExp][] = [
  ["only", /^(?:please\s+)?(?:show\s+(?:me\s+)?)?(?:only|just)\s+(?:show\s+)?/],
  ["star", /^(?:please\s+)?(?:star|highlight|mark)\s+/],
  ["hide", /^(?:please\s+)?(?:hide|exclude)\s+/],
  ["remove", /^(?:please\s+)?(?:remove|drop|take out|delete)\s+/],
  ["add", /^(?:please\s+)?(?:add|include|mix in)\s+/],
  ["rank", /^(?:please\s+)?(?:rank|sort|order)\s+(?:(?:models|everything|them|it)\s+)?by\s+/],
];
const ALONE: Record<string, Verb> = {
  hide: "hide",
  only: "only",
  "show only": "only",
  star: "star",
  highlight: "star",
  add: "add",
  "rank by": "rank",
  rank: "rank",
  remove: "remove",
};
export const PROMPTS: { verb: Verb; text: string }[] = [
  { verb: "add", text: "add " },
  { verb: "only", text: "show only " },
  { verb: "hide", text: "hide " },
  { verb: "star", text: "star " },
  { verb: "rank", text: "rank by " },
];

/* ---------- the changes ---------- */

const hide =
  (ids: string[]) =>
  (p: CommandPage) =>
  (c: IndexConfig): IndexConfig => ({
    ...c,
    ...compactVisibility(new Set([...hiddenIds(c, p.pool, p.autoHidden), ...ids]), p.pool),
  });
const only =
  (ids: string[]) =>
  (p: CommandPage) =>
  (c: IndexConfig): IndexConfig => {
    const keep = new Set(ids);
    return { ...c, excludeModels: p.pool.filter((id) => !keep.has(id)), onlyModels: undefined };
  };
const star =
  (ids: string[]) =>
  () =>
  (c: IndexConfig): IndexConfig => ({ ...c, highlight: ids.slice(0, 12) });
// None of these names the result: `apply` (components/ask/use-assistant.ts) does, for every change the bar and the assistant make.
/** A benchmark at `share` percent of the mix; what was there keeps its proportions in the rest. */
export const addBenchmark =
  (id: string, share: number) =>
  () =>
  (c: IndexConfig): IndexConfig => {
    const others = Object.fromEntries(Object.entries(c.weights).filter(([k, w]) => w > 0 && k !== id)),
      total = Object.values(others).reduce((a, w) => a + w, 0);
    return {
      ...c,
      weights: { ...others, [id]: total ? Number(((total * share) / (100 - share)).toPrecision(4)) : 100 },
    };
  };
/** Several benchmarks at once: beside what is there, or in its place. A ranking by many benchmarks keeps today's leading models, which the older ones never tested. */
export const addBenchmarks =
  (ids: string[], fresh: boolean) =>
  (p: CommandPage) =>
  (c: IndexConfig): IndexConfig => {
    const kept = fresh ? {} : Object.fromEntries(Object.entries(c.weights).filter(([, w]) => w > 0)),
      had = Object.values(kept),
      each = had.length ? had.reduce((a, w) => a + w, 0) / had.length : 20;
    const next = {
      ...c,
      weights: {
        ...kept,
        ...Object.fromEntries(ids.filter((id) => !(id in kept)).map((id) => [id, Number(each.toPrecision(4))])),
      },
      required: fresh ? [] : c.required,
      ...(fresh ? { optional: undefined } : {}),
    };
    return fresh && ids.length > 1 ? withLeaders(p.snapshot, next) : next;
  };
const drop =
  (id: string) =>
  () =>
  (c: IndexConfig): IndexConfig => {
    const weights = Object.fromEntries(Object.entries(c.weights).filter(([k]) => k !== id));
    return Object.values(weights).some((w) => w > 0)
      ? { ...c, weights, required: c.required.filter((k) => k !== id) }
      : c;
  };
const rankBy =
  (id: string) =>
  () =>
  (c: IndexConfig): IndexConfig => ({ ...c, weights: { [id]: 100 }, required: [], optional: undefined });
const published =
  (mix: () => IndexConfig) =>
  () =>
  (c: IndexConfig): IndexConfig => {
    const m = mix();
    return { ...c, name: m.name, weights: m.weights, required: [], optional: undefined };
  };

/* ---------- reading them ---------- */

const DID: Record<Verb, string> = {
  hide: "Hid",
  only: "Showing only",
  star: "Starred",
  add: "Added",
  rank: "Ranking by",
  remove: "Removed",
};
const SAY: Record<Verb, string> = {
  hide: "Hide",
  only: "Show only",
  star: "Star",
  add: "Add",
  rank: "Rank by",
  remove: "Remove",
};
const usable = (b: CatalogBenchmark) => !!b.board && b.category !== "speed" && b.category !== "cost";
const count = (n: number) => `${n} model${n === 1 ? "" : "s"}`;

/** "add frontiermath 30%": the verb, what it is about and a share if one is given. */
export function readVerb(query: string): { verb: Verb; noun: string; share?: number } | undefined {
  const q = query.toLowerCase().trim();
  if (q in ALONE) return { verb: ALONE[q], noun: "" };
  for (const [verb, re] of VERBS) {
    if (!re.test(q)) continue;
    let noun = q.replace(re, "").trim();
    const pct = /\s+(?:at\s+|to\s+)?([1-9]\d?)\s*(?:%|percent)$/.exec(noun);
    if (pct) noun = noun.slice(0, pct.index);
    noun = noun
      .replace(/\s+(?:to|from|in|on|out of|for) (?:the |my )?(?:mix|page|charts?|ranking|list)$/, "")
      .replace(/^(?:the|all|all the|any|every)\s+/, "")
      .trim();
    return { verb, noun, ...(pct ? { share: Number(pct[1]) } : {}) };
  }
}

/** Which models a phrase means: a lab's, one model, or whatever a search for it finds ("open weights", "under $0.10"). Nothing when a word of it is left over. */
function modelsOf(noun: string, c: Catalog): { ids: string[]; name: string; labId?: string } | undefined {
  const bare = noun.replace(/\s+models?$/, ""),
    key = bare.replace(/[^a-z0-9]/g, "");
  if (!key) return undefined;
  const parts = bare.split(/\s*,\s*|\s+and\s+/).filter(Boolean);
  if (parts.length > 1) {
    const each = parts.map((p) => modelsOf(p, c));
    if (each.every(Boolean))
      return { ids: [...new Set(each.flatMap((e) => e!.ids))], name: each.map((e) => e!.name).join(" and ") };
  }
  const lab = c.labs.find((l) => l.names.some((n) => n.compact === key));
  if (lab)
    return {
      ids: c.models
        .filter((m) => m.labId === lab.id)
        .sort(byRank)
        .map((m) => m.id),
      name: lab.name,
      labId: lab.id,
    };
  const m = exactModel(bare, c);
  if (m) return { ids: [m.id], name: m.name, labId: m.labId };
  const reading = readNeed(noun, c.models, c.labs);
  if (!reading || reading.rest.length) return undefined;
  const ids = answerNeed(reading.need, c.models).rows.map((x) => x.id),
    weights = reading.need.open != null && reading.spans.length === 1;
  // "Open weights" means every open model, not only the ranked ones a search lists.
  return {
    ids: weights
      ? c.models
          .filter((x) => x.open === reading.need.open)
          .sort(byRank)
          .map((x) => x.id)
      : ids,
    name: weights ? (reading.need.open ? "open weights" : "closed weights") : noun,
  };
}
const byRank = (a: SearchModel, b: SearchModel) => (a.rank ?? 1e4) - (b.rank ?? 1e4);

/** What the bar can do about a query. Empty when it is no command, or when part of it isn't understood (that goes to the agent). */
export function commandsFor(query: string, c: Catalog, page?: CommandPage & { config: IndexConfig }): Command[] {
  const read = readVerb(repaired(query, c));
  if (!read) return [];
  const { verb, noun, share } = read,
    inMix = (id: string) => (page?.config.weights[id] ?? 0) > 0;
  const about = (b: CatalogBenchmark) => (b.short && b.name.length > 34 ? b.short : b.name);
  const board = (v: Verb, b: CatalogBenchmark): Command => {
    const s = share ?? 25,
      name = about(b);
    if (v === "rank")
      return {
        key: `rank:${b.id}`,
        verb: v,
        label: `Rank by ${name} alone`,
        done: `Ranking by ${name}`,
        change: rankBy(b.id),
      };
    if (v === "remove")
      return {
        key: `drop:${b.id}`,
        verb: v,
        label: `Take ${name} out of the mix`,
        done: `Took ${name} out of the mix`,
        change: drop(b.id),
      };
    return {
      key: `add:${b.id}`,
      verb: v,
      label: inMix(b.id) ? `Set ${name} to ${s}% of the mix` : `Add ${name} to the mix`,
      meta: `${s}%`,
      done: inMix(b.id) ? `${name} is now ${s}% of the mix` : `Added ${name} at ${s}%`,
      change: addBenchmark(b.id, s),
    };
  };
  const models = (v: Verb, m: NonNullable<ReturnType<typeof modelsOf>>): Command[] => {
    const ids = page ? m.ids.filter((id) => page.pool.includes(id)) : m.ids;
    if (!ids.length) return [];
    const make = v === "only" ? only(ids) : v === "star" ? star(ids) : hide(ids),
      many = ids.length > 1,
      w = v === "remove" ? "hide" : v;
    return [
      {
        key: `${w}:${m.name}`,
        verb: w,
        label: `${SAY[w]} ${m.name}`,
        done: `${DID[w]} ${m.name}`,
        labId: m.labId,
        models: ids,
        ...(many ? { meta: count(w === "star" ? Math.min(12, ids.length) : ids.length) } : {}),
        change: make,
      },
    ];
  };
  if (!noun) {
    // The verb alone: what there is to do it to.
    if (verb === "add" || verb === "rank")
      return c.benchmarks
        .filter((b) => b.board?.counts && usable(b) && !inMix(b.id))
        .sort(boardOrder)
        .slice(0, 7)
        .map((b) => board(verb, b));
    if (verb === "remove" && page)
      return c.benchmarks
        .filter((b) => inMix(b.id))
        .slice(0, 7)
        .map((b) => board(verb, b));
    if (verb === "star")
      return c.models
        .filter((m) => m.rank)
        .sort(byRank)
        .slice(0, 7)
        .flatMap((m) => models(verb, { ids: [m.id], name: m.name, labId: m.labId }));
    return [
      ...models(verb, { ids: c.models.filter((m) => m.open).map((m) => m.id), name: "open weights" }),
      ...c.labs
        .filter((l) => l.rank)
        .sort((a, b) => a.rank! - b.rank!)
        .slice(0, 6)
        .flatMap((l) =>
          models(verb, { ids: c.models.filter((m) => m.labId === l.id).map((m) => m.id), name: l.name, labId: l.id }),
        ),
    ];
  }
  if (verb === "only" && /^(?:all|every|everything)(?: models?)?$/.test(noun)) return [showAll];
  if (verb === "rank" || verb === "add") {
    if (verb === "rank" && page) {
      if (
        /^(?:the )?(?:aa|artificial analysis)(?: intelligence)?(?: index)?$/.test(noun) &&
        latestAAIndex(page.snapshot) &&
        scoreSource(page.config) !== "aa"
      )
        return [
          {
            key: "rank:aa",
            verb,
            label: "Rank by Artificial Analysis Index",
            done: "Ranking by Artificial Analysis Index",
            change: (p) => published(() => aaIndexMix(p.snapshot))(),
          },
        ];
      if (
        /^(?:the )?(?:si|singularity)(?: index)?$/.test(noun) &&
        hasSingularity(page.snapshot) &&
        scoreSource(page.config) !== "si"
      )
        return [
          {
            key: "rank:si",
            verb,
            label: `Rank by ${SI_NAME}`,
            done: `Ranking by ${SI_NAME}`,
            change: published(singularityMix),
          },
        ];
    }
    const b = boardNamed(noun, c, 1);
    return b && usable(b) && b.id !== SI_ID && !b.id.startsWith("aa-intelligence-index-v") ? [board(verb, b)] : [];
  }
  const m = modelsOf(noun, c),
    b = verb === "remove" || (!m && verb === "hide") ? boardNamed(noun, c) : undefined;
  if (b && inMix(b.id)) return [board("remove", b)];
  return m ? models(verb, m) : [];
}
const showAll: Command = {
  key: "all",
  verb: "only",
  label: "Show every model",
  done: "Showing every model",
  change: () => (c) => ({ ...c, ...SHOW_ALL }),
};
/** Models the current view leaves out can all be brought back. */
export const showEverything = (query: string): Command[] =>
  /^(?:show|bring back|unhide)\s+(?:me\s+)?(?:all|every|everything)(?:\s+(?:the\s+)?models?)?$/.test(
    query.trim().toLowerCase(),
  )
    ? [showAll]
    : [];
