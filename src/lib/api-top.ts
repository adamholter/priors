import type { Snapshot } from "@/data/types";
import { defaultConfig } from "@/engine";
import { readTopic, TOPIC_NAMES, type Topic } from "./api-topics";
import { modelDirectory, type ModelItem } from "./model-directory";
import {
  categoryStanding,
  compareView,
  DOMAIN_MIN_BENCHMARKS,
  NOT_A_DOMAIN,
  olderIds,
  rankingField,
} from "./model-view";
import { categoriesOf } from "@/data/categories";
import { SITE_URL } from "./site-meta";

/** Best result per model on each benchmark, best first: what `publicApi` publishes, without results an author only estimated. */
export type Boards = Map<string, { model: string; score: number }[]>;
export type Table = { body: object; csv: () => string } | { error: string; status: 400 | 404 };

const MAX_TOP = 50;
const MAX_TOPICS = 10;
const TOPIC_WORD = /^[a-z0-9][a-z0-9 .&+_-]{0,39}$/;
/** A model joins a topic's list when it has taken this share of the benchmarks its best-covered model has: three good results out of 70 are not a place. */
const MIN_COVERAGE = 0.2;
const PARAMS = ["topic", "top", "models", "maxCost", "open", "older", "sort", "format"];
const SORTS = ["rank", "cost", "planCost", "speed"];

export const TOP_HELP = {
  topic: `One or more, comma-separated: ${TOPIC_NAMES.join(", ")}, or any word to search benchmarks for. Each topic counts equally. Without one, models are ranked by the site's default index.`,
  top: `How many models, 1 to ${MAX_TOP}. Default 10.`,
  models: "Exactly these model ids instead, comma-separated.",
  maxCost: "Only models whose costUsd is at most this, such as 5.",
  open: "1 for open-weight models only.",
  older: "1 to include models a newer version has replaced.",
  sort: "rank (default), cost, planCost or speed. Picks the top models first, then sorts them.",
  format: "json (default) or csv.",
};

const cell = (v: unknown) => {
  // A spreadsheet runs text that starts like a formula.
  const s = v == null ? "" : typeof v === "string" && /^\s*[=+\-@]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(",") + "\n").join("");
const tidy = (v: number | undefined, digits = 4) => (v == null ? undefined : +v.toPrecision(digits));
const list = (v: string | null) => [
  ...new Set(
    (v ?? "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  ),
];

interface Pick {
  topics: Topic[];
  models: ReturnType<typeof row>[];
}

function row(snapshot: Snapshot, m: ModelItem, topics: Record<string, { standing: number; benchmarks: number }>) {
  const mix = defaultConfig(snapshot),
    at = (costBasis: "api" | "subscription") => {
      const priced = { ...mix, costBasis };
      return compareView(snapshot, m.id, undefined, priced, priced).a;
    };
  const api = at("api"),
    plan = at("subscription");
  const each = Object.values(topics);
  return {
    rank: 0,
    id: m.id,
    name: m.name,
    lab: m.labName,
    ...(each.length && { standing: tidy(each.reduce((n, t) => n + t.standing, 0) / each.length, 3)!, topics }),
    ...(m.score != null && { score: m.score }),
    ...(api.effort && api.effort !== "default" && { effort: api.effort }),
    ...(api.costUsd != null && { costUsd: tidy(api.costUsd)! }),
    ...(plan.costUsd != null && { planCostUsd: tidy(plan.costUsd)! }),
    ...(api.tpt != null && { seconds: tidy(api.tpt)! }),
    ...(api.speed != null && { tokensPerSecond: tidy(api.speed)! }),
    ...(m.openWeights != null && { openWeights: m.openWeights }),
    ...(m.releaseDate && { released: m.releaseDate }),
    page: `${SITE_URL}/models/${encodeURIComponent(m.id)}`,
  };
}

/** The models a query asks for, in its order. */
function pick(snapshot: Snapshot, query: URLSearchParams): Pick | { error: string; status: 400 | 404 } {
  const bad = (error: string) => ({ error, status: 400 as const });
  const unknown = [...query.keys()].find((k) => !PARAMS.includes(k));
  if (unknown) return bad(`No parameter "${unknown}". Use ${PARAMS.join(", ")}.`);
  const top = Number(query.get("top") ?? 10),
    maxCost = query.has("maxCost") ? Number(query.get("maxCost") || NaN) : Infinity,
    sort = query.get("sort") ?? "rank",
    format = query.get("format") ?? "json";
  if (!Number.isInteger(top) || top < 1 || top > MAX_TOP)
    return bad(`top must be a whole number from 1 to ${MAX_TOP}.`);
  if (Number.isNaN(maxCost)) return bad("maxCost must be a number of US dollars per task, such as 5.");
  if (!SORTS.includes(sort)) return bad(`sort must be one of ${SORTS.join(", ")}.`);
  if (format !== "json" && format !== "csv") return bad("format must be json or csv.");

  const topics: Topic[] = [],
    words = list(query.get("topic")?.toLowerCase() ?? null);
  if (words.length > MAX_TOPICS) return bad(`At most ${MAX_TOPICS} topics.`);
  for (const word of words) {
    if (!TOPIC_WORD.test(word)) return bad("A topic is a word or two, up to 40 letters and digits.");
    const t = readTopic(snapshot, word);
    if (!t)
      return bad(`No benchmarks for topic "${word}". Topics: ${TOPIC_NAMES.join(", ")}, or a word to search for.`);
    // "code,coding" is one topic, not two.
    if (!topics.some((x) => x.readAs === t.readAs)) topics.push(t);
  }
  const mix = defaultConfig(snapshot),
    { perBench, result } = rankingField(snapshot, mix, mix),
    table = categoryStanding(snapshot, perBench, new Set(result.ranked.map((r) => r.model.id)), (b) =>
      topics.filter((t) => t.ids.has(b.id)).map((t) => t.topic),
    );
  const floor = new Map(
    [...table].map(([t, models]) => [
      t,
      Math.max(DOMAIN_MIN_BENCHMARKS, Math.ceil(MIN_COVERAGE * Math.max(...[...models.values()].map((m) => m.n)))),
    ]),
  );
  const standings = (id: string) =>
    Object.fromEntries(
      topics.flatMap(({ topic }) => {
        const m = table.get(topic)?.get(id);
        return m ? [[topic, { standing: tidy((m.sum / m.n) * 100, 3)!, benchmarks: m.n }]] : [];
      }),
    );
  const items = modelDirectory(snapshot).items,
    named = list(query.get("models"));
  let models: Pick["models"];
  if (named.length) {
    if (named.length > MAX_TOP) return bad(`At most ${MAX_TOP} models.`);
    const byId = new Map(items.map((m) => [m.id, m])),
      missing = named.find((id) => !byId.has(id));
    if (missing) return { error: `No model "${missing}". Ids are listed at ${SITE_URL}/api/v1/models`, status: 404 };
    models = named.map((id) => row(snapshot, byId.get(id)!, standings(id)));
  } else {
    // The default index's own list is its current models; a replaced one keeps its score there without a rank.
    const pool = items.filter((m) => (query.get("older") === "1" ? m.score != null : m.rank != null));
    models = pool
      .filter((m) => query.get("open") !== "1" || m.openWeights)
      .filter((m) => topics.every((t) => (table.get(t.topic)?.get(m.id)?.n ?? 0) >= (floor.get(t.topic) ?? Infinity)))
      .map((m) => row(snapshot, m, standings(m.id)));
  }
  models = models
    .filter((m) => maxCost === Infinity || (m.costUsd != null && m.costUsd <= maxCost))
    .sort((a, b) => (topics.length ? (b.standing ?? -1) - (a.standing ?? -1) : 0) || (b.score ?? -1) - (a.score ?? -1))
    .slice(0, named.length || top)
    .map((m, i) => ({ ...m, rank: i + 1 }));
  const by = { cost: "costUsd", planCost: "planCostUsd", speed: "tokensPerSecond" }[sort] as "costUsd" | undefined;
  if (by) {
    const last = (v: number | undefined) => (v == null ? Infinity : sort === "speed" ? -v : v);
    models.sort((a, b) => (last(a[by]) === last(b[by]) ? a.rank - b.rank : last(a[by]) - last(b[by])));
  }
  return { topics, models };
}

const about = (topics: Topic[]) => topics.map(({ topic, readAs, ids }) => ({ topic, readAs, benchmarks: ids.size }));

/** `/top`: the best models for some topics, with what a task costs on each. */
export function topModels(snapshot: Snapshot, query: URLSearchParams): Table {
  const found = pick(snapshot, query);
  if ("error" in found) return found;
  const { topics, models } = found;
  return {
    body: { topics: about(topics), models },
    csv: () => {
      const fields = [
        "effort",
        "costUsd",
        "planCostUsd",
        "seconds",
        "tokensPerSecond",
        "openWeights",
        "released",
      ] as const;
      return toCsv([
        [
          "rank",
          "id",
          "name",
          "lab",
          "score",
          "standing",
          ...topics.flatMap((t) => [t.topic, `${t.topic} benchmarks`]),
          ...fields,
        ],
        ...models.map((m) => [
          ...[m.rank, m.id, m.name, m.lab, m.score, m.standing],
          ...topics.flatMap((t) => [m.topics?.[t.topic]?.standing, m.topics?.[t.topic]?.benchmarks]),
          ...fields.map((f) => m[f]),
        ]),
      ]);
    },
  };
}

/** `/places`: one row per benchmark, one column per model, each cell the model's place among every model measured there. */
export function places(snapshot: Snapshot, query: URLSearchParams, boards: Boards): Table {
  const found = pick(snapshot, query);
  if ("error" in found) return found;
  const { topics, models } = found,
    older = olderIds(snapshot);
  const wanted = topics.length
    ? snapshot.benchmarks.filter((b) => topics.some((t) => t.ids.has(b.id)))
    : snapshot.benchmarks.filter(
        (b) =>
          !b.proxy &&
          !b.variantOf &&
          !b.stoppedPublishing &&
          !older.has(b.id) &&
          categoriesOf(b).some((c) => !NOT_A_DOMAIN.has(c)),
      );
  const rows = wanted
    .flatMap((b) => {
      const list = boards.get(b.id) ?? [],
        at: Record<string, number> = {};
      for (const { id } of models) {
        const mine = list.find((r) => r.model === id);
        // Models with the same result share a place.
        if (mine) at[id] = 1 + list.findIndex((r) => r.score === mine.score);
      }
      if (!Object.keys(at).length) return [];
      const topic = topics.filter((t) => t.ids.has(b.id)).map((t) => t.topic);
      return [
        {
          id: b.id,
          name: b.name,
          categories: categoriesOf(b),
          ...(topic.length && { topics: topic }),
          models: list.length,
          places: at,
        },
      ];
    })
    .sort((a, b) => Object.keys(b.places).length - Object.keys(a.places).length || a.name.localeCompare(b.name));
  return {
    body: { topics: about(topics), models, benchmarks: rows },
    csv: () =>
      toCsv([
        ["benchmark", "name", topics.length ? "topics" : "categories", "models measured", ...models.map((m) => m.name)],
        ...rows.map((r) => [
          ...[r.id, r.name, (r.topics ?? r.categories).join("; "), r.models],
          ...models.map((m) => r.places[m.id]),
        ]),
      ]),
  };
}
