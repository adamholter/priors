import { createHash } from "node:crypto";
import { categoriesOf } from "@/data/categories";
import { OPEN_BOARDS, OPEN_SOURCES } from "@/data/open-sources";
import type { Benchmark, Snapshot } from "@/data/types";
import { inferredObservation } from "@/engine";
import { SUBSIDY_HELP, subsidies } from "@/lib/api-subsidies";
import { places, topModels, TOP_HELP, type Boards } from "@/lib/api-top";
import { SITE_URL } from "@/lib/site-meta";

/**
 * The public API at `/api/v1`: the published scores, for anyone who would otherwise scrape the pages. A list carries a `version` per
 * item, a hash of that item's own page, so a reader fetches only what changed. The whole dataset is a file on GitHub, which costs us nothing to serve.
 */
const RAW = "https://raw.githubusercontent.com/adamholter/priors";
export const LATEST_FILE = `${RAW}/data-live/data/snapshots/latest.json.gz`;
export const dayFile = (date: string) => `${RAW}/main/data/snapshots/${date}.json.gz`;
export const API_URL = `${SITE_URL}/api/v1`;
const CREDIT =
  "Free to use, no key. Credit Priors (mypriors.com) and the benchmark's own publisher. The scores are the publishers' and some limit reuse: `license` is set where a publisher states an open one.";
/** Set in Vercel's firewall, not here: docs/operations.md, "Rate limits". */
const LIMIT =
  "3,000 requests per 10 minutes from one IP address, then 429 until the 10 minutes are up. For everything at once, use /dataset.";

export interface ApiScore {
  /** Reasoning effort; absent when the publisher does not say. */ effort?: string;
  score: number;
  ci?: [number, number];
  /** Measured cost of one task, never a token price. */ costUsd?: number;
  seconds?: number;
  outputTokens?: number;
  /** The tool the model ran in. */ harness?: string;
  /** The author estimated this instead of running it. */ estimated?: true;
  note?: string;
  source?: string;
}
interface ApiBenchmark {
  id: string;
  name: string;
  description: string;
  categories: string[];
  unit: string;
  higherIsBetter: boolean;
  source: string;
  license?: string;
  /** The newer release that replaced this one. */ replacedBy?: string;
  updated?: string;
  page: string;
}
interface ApiModel {
  id: string;
  name: string;
  lab: string;
  labName: string;
  released?: string;
  openWeights?: boolean;
  paramsB?: number;
  page: string;
}
type Row = ApiScore & { benchmark: string; model: string };
type Listed<T> = T & { scores: number; version: string; url: string };
export interface PublicApi {
  date: string;
  version: string;
  benchmarks: Listed<ApiBenchmark>[];
  models: Listed<ApiModel>[];
  benchmark: (id: string) => object | undefined;
  model: (id: string) => object | undefined;
  /** Each benchmark's models at their best result, best first. */ best: Boards;
}

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
const host = (url: string) => (URL.canParse(url) ? new URL(url).host : "");
const licenseOf = (b: Benchmark) => (OPEN_BOARDS[b.id] ?? OPEN_SOURCES[host(b.url)])?.license;

function scoresOf(s: Snapshot): Row[] {
  const efforts = new Map(s.variants.map((v) => [v.id, v])),
    split = (variantId: string) => {
      const v = efforts.get(variantId),
        [model, rest = ""] = variantId.split("@"),
        effort = v?.effort ?? rest.split("~")[0];
      return { model: v?.modelId ?? model, ...(effort && effort !== "default" ? { effort } : {}) };
    };
  const rows: Row[] = [],
    ran = new Set<string>();
  for (const o of s.observations) {
    if (inferredObservation(o)) continue;
    ran.add(`${o.benchmarkId}|${o.variantId}`);
    rows.push({
      benchmark: o.benchmarkId,
      ...split(o.variantId),
      score: o.value,
      ...(o.ci && { ci: o.ci }),
      ...(o.costUsd !== undefined && { costUsd: o.costUsd }),
      ...(o.durationSec !== undefined && { seconds: o.durationSec }),
      ...(o.outputTokens !== undefined && { outputTokens: o.outputTokens }),
      ...(o.harness && { harness: o.harness }),
      ...(o.note && { note: o.note }),
      ...(o.sourceUrl && { source: o.sourceUrl }),
    });
  }
  for (const e of s.estimates ?? [])
    if (e.estimateKind === "author" && !ran.has(`${e.benchmarkId}|${e.variantId}`))
      rows.push({
        benchmark: e.benchmarkId,
        ...split(e.variantId),
        score: e.value,
        ...(e.costUsd !== undefined && { costUsd: e.costUsd }),
        ...(e.durationSec !== undefined && { seconds: e.durationSec }),
        estimated: true,
        ...(e.sourceUrl && { source: e.sourceUrl }),
      });
  return rows;
}

function build(s: Snapshot): PublicApi {
  // Prices and plan limits are not test results; they stay in the whole dataset.
  const boards = s.benchmarks.filter((b) => !b.proxy),
    higher = new Map(boards.map((b) => [b.id, b.higherIsBetter])),
    llms = s.models.filter((m) => m.kind === "llm"),
    known = new Set(llms.map((m) => m.id)),
    labs = new Map(s.labs.map((l) => [l.id, l.name])),
    replacedBy = new Map(
      boards.flatMap((b) =>
        b.versionPolicy?.kind === "fresh" && b.versionPolicy.supersedes ? [[b.versionPolicy.supersedes, b.id]] : [],
      ),
    ),
    rows = scoresOf(s).filter((r) => higher.has(r.benchmark) && known.has(r.model)),
    byBoard = Map.groupBy(rows, (r) => r.benchmark),
    byModel = Map.groupBy(rows, (r) => r.model);
  for (const [id, list] of byBoard) list.sort((a, b) => (higher.get(id) ? b.score - a.score : a.score - b.score));

  const names = new Map(llms.map((m) => [m.id, m.name]));
  const boardPages = new Map(
    boards.map((b) => {
      const license = licenseOf(b),
        next = replacedBy.get(b.id);
      const facts: ApiBenchmark = {
        id: b.id,
        name: b.name,
        description: b.description,
        categories: categoriesOf(b),
        unit: b.unit,
        higherIsBetter: b.higherIsBetter,
        source: b.url,
        ...(license && { license }),
        ...(next && { replacedBy: next }),
        ...(b.lastUpdated && { updated: b.lastUpdated }),
        page: `${SITE_URL}/benchmarks/${encodeURIComponent(b.id)}`,
      };
      const scores = (byBoard.get(b.id) ?? []).map(({ benchmark: _, model, ...score }) => ({
        model,
        name: names.get(model),
        ...score,
      }));
      return [b.id, { ...facts, scores }];
    }),
  );
  const modelPages = new Map(
    llms.map((m) => {
      const facts: ApiModel = {
        id: m.id,
        name: m.name,
        lab: m.labId,
        labName: labs.get(m.labId) ?? m.labId,
        ...(m.releaseDate && { released: m.releaseDate }),
        ...(m.openWeights !== undefined && { openWeights: m.openWeights }),
        ...(m.paramsB !== undefined && { paramsB: m.paramsB }),
        page: `${SITE_URL}/models/${encodeURIComponent(m.id)}`,
      };
      const scores = (byModel.get(m.id) ?? []).map(({ model: _, ...score }) => score);
      return [m.id, { ...facts, scores }];
    }),
  );
  const listed = <T extends { id: string; scores: unknown[] }>(kind: string, pages: Map<string, T>) =>
    [...pages.values()].map((page) => ({
      ...page,
      scores: page.scores.length,
      version: hash(page),
      url: `${API_URL}/${kind}/${encodeURIComponent(page.id)}`,
    }));
  const benchmarks = listed("benchmarks", boardPages),
    models = listed("models", modelPages);
  const versions = new Map([...benchmarks, ...models].map((x) => [x.url, x.version]));
  const one = <T extends { id: string }>(kind: string, pages: Map<string, T>) => {
    return (id: string) => {
      const page = pages.get(id);
      return page && { version: versions.get(`${API_URL}/${kind}/${encodeURIComponent(id)}`), ...page };
    };
  };
  const best: Boards = new Map(
    [...byBoard].map(([id, list]) => {
      const first = new Map<string, Row>();
      for (const r of list) if (!r.estimated && !first.has(r.model)) first.set(r.model, r);
      return [id, [...first.values()]];
    }),
  );
  return {
    date: s.date,
    version: hash([benchmarks, models]),
    benchmarks,
    models,
    benchmark: one("benchmarks", boardPages),
    model: one("models", modelPages),
    best,
  };
}

const built = new WeakMap<Snapshot, PublicApi>();
/** `loadSnapshot` hands out one object until the data changes, so each dataset is worked out once per server. */
export function publicApi(s: Snapshot): PublicApi {
  let api = built.get(s);
  if (!api) built.set(s, (api = build(s)));
  return api;
}

export type ApiAnswer =
  { body: object } | { csv: string; name: string } | { redirect: string } | { error: string; status: 400 | 404 };
/** What one address answers. `path` is what follows `/api/v1`. */
export function answer(s: Snapshot, path: string[], query = new URLSearchParams()): ApiAnswer {
  const [kind = "", id, ...rest] = path;
  if (rest.length) return { error: `Nothing here. Start at ${API_URL}`, status: 404 };
  if (kind === "dataset" && id === undefined) {
    const date = query.get("date");
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "date must be YYYY-MM-DD", status: 400 };
    return { redirect: date && date !== s.date ? dayFile(date) : LATEST_FILE };
  }
  const api = publicApi(s),
    stamp = { date: api.date, version: api.version };
  if (id !== undefined) {
    const page = kind === "benchmarks" ? api.benchmark(id) : kind === "models" ? api.model(id) : undefined;
    if (page) return { body: page };
    return kind === "benchmarks" || kind === "models"
      ? { error: `No ${kind.slice(0, -1)} "${id}". Ids are listed at ${API_URL}/${kind}`, status: 404 }
      : { error: `Nothing here. Start at ${API_URL}`, status: 404 };
  }
  if (kind === "top" || kind === "places" || kind === "subsidies") {
    const table =
      kind === "top" ? topModels(s, query) : kind === "places" ? places(s, query, api.best) : subsidies(s, query);
    if ("error" in table) return table;
    return query.get("format") === "csv"
      ? { csv: table.csv(), name: `priors-${kind}-${api.date}.csv` }
      : { body: { ...stamp, ...table.body } };
  }
  if (kind === "benchmarks") return { body: { ...stamp, benchmarks: api.benchmarks } };
  if (kind === "models") return { body: { ...stamp, models: api.models } };
  if (kind === "status")
    return {
      body: { ...stamp, published: s.generatedAt, benchmarks: api.benchmarks.length, models: api.models.length },
    };
  if (kind) return { error: `Nothing here. Start at ${API_URL}`, status: 404 };
  return {
    body: {
      ...stamp,
      terms: CREDIT,
      docs: `${SITE_URL}/tools#api`,
      limit: LIMIT,
      polling:
        "Read /status, and stop if `version` is the one you have. Each item in a list has its own `version` too. `version` covers scores and models; `published` moves with every publish, plan data included.",
      webhooks: `To be told instead of polling, POST {"url": "https://..."} to ${API_URL}/webhooks. How it works: ${SITE_URL}/docs/webhooks`,
      endpoints: {
        top: `${API_URL}/top?topic=finance,coding&top=10`,
        places: `${API_URL}/places?topic=finance,coding&top=10&format=csv`,
        subsidies: `${API_URL}/subsidies`,
        status: `${API_URL}/status`,
        benchmarks: `${API_URL}/benchmarks`,
        benchmark: `${API_URL}/benchmarks/{id}`,
        models: `${API_URL}/models`,
        model: `${API_URL}/models/{id}`,
        dataset: `${API_URL}/dataset`,
        datasetOnADay: `${API_URL}/dataset?date=YYYY-MM-DD`,
        webhooks: `${API_URL}/webhooks`,
      },
      subsidies: {
        about:
          "What a dollar buys on every subscription plan, in API use, with running promotions and every limit reset.",
        fields: SUBSIDY_HELP,
      },
      topAndPlaces: {
        top: "The best models for some topics, with the measured cost of a task on each.",
        places: "Where each of those models places on every benchmark in the topics, among all models measured on it.",
        parameters: TOP_HELP,
        fields: {
          standing:
            "0 to 100: the model's average place across the topic's benchmarks, 100 being first on all of them. The mean of the topics when there are several.",
          score: "The site's default index.",
          costUsd: "Measured cost of one task at API prices, at `effort`. Not from the topic's own benchmarks.",
          planCostUsd: "The same task at what a subscriber to the lab's plan pays.",
        },
      },
    },
  };
}
