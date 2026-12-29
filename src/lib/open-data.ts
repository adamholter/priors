import { categoriesOf } from "@/data/categories";
import { inferredObservation } from "@/engine";
import { withToday } from "@/data/new-models";
import { NEUTRAL_HOSTS, OPEN_BOARDS, OPEN_SOURCES } from "@/data/open-sources";
import type { Snapshot } from "@/data/types";
import type { HistoryArchive } from "@/lib/history-archive";

const host = (url: string | undefined) => {
  try {
    return new URL(url ?? "").host;
  } catch {
    return "";
  }
};
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-|-$/g, "");

export interface OpenBenchmark {
  id: string;
  name: string;
  description: string;
  category: string;
  categories: string[];
  unit: string;
  higherIsBetter: boolean;
  url: string;
  publisher: string;
  license?: string;
  updated?: string;
  final?: string;
}
export interface OpenModel {
  id: string;
  name: string;
  lab: string;
  released?: string;
  openWeights?: boolean;
  labels: string[];
}
/** b, m: index into `benchmarks` and `models`. e: reasoning effort. h: the tool it ran in. first: the day the score was first seen. */
export interface OpenScore {
  b: number;
  m: number;
  v: number;
  e?: string;
  h?: string;
  ci?: [number, number];
  usd?: number;
  sec?: number;
  tokens?: number;
  first?: string;
  src?: string;
}
export interface OpenData {
  version: 1;
  generatedAt: string;
  date: string;
  benchmarks: OpenBenchmark[];
  models: OpenModel[];
  scores: OpenScore[];
}

/** The published scores Priors may pass on, from the boards `open-sources.ts` names. Estimates, plan prices and model records from other sites stay out. */
export function openData(s: Snapshot, archive: HistoryArchive | null): OpenData {
  const from = (b: Snapshot["benchmarks"][number]) => OPEN_BOARDS[b.id] ?? OPEN_SOURCES[host(b.url)];
  // Two readers can carry one board ("bg-clockbench" beside "clockbench"): the board's own reader wins.
  const plain = (id: string) => id.replace(/^(bg|bh)-/, ""),
    own = new Set(s.benchmarks.map((b) => b.id));
  const boards = s.benchmarks.filter((b) => !b.proxy && from(b) && (plain(b.id) === b.id || !own.has(plain(b.id)))),
    at = new Map(boards.map((b, i) => [b.id, i]));
  const benchmarks = boards.map((b): OpenBenchmark => {
    const categories: string[] = categoriesOf(b);
    return {
      id: plain(b.id),
      name: b.name,
      description: b.description,
      category: categories[0],
      categories,
      unit: b.unit,
      higherIsBetter: b.higherIsBetter,
      url: b.url,
      ...from(b)!,
      ...(b.lastUpdated ? { updated: b.lastUpdated } : {}),
      ...(b.stoppedPublishing ? { final: b.stoppedPublishing } : {}),
    };
  });
  const variants = new Map(s.variants.map((v) => [v.id, v])),
    known = new Map(s.models.map((m) => [m.id, m])),
    labs = new Map(s.labs.map((l) => [l.id, l.name]));
  const seen = archive ? withToday(archive.firstSeen(), s, inferredObservation) : undefined;
  const models: OpenModel[] = [],
    modelAt = new Map<string, number>();
  // Every language model is listed, scored here or not, so a reader can match names from another open source to it.
  const byId = new Map<string, number>();
  for (const m of s.models) {
    if (m.kind !== "llm") continue;
    const id = /^(aa|vals-model)-/.test(m.id) ? slug(m.name) : m.id,
      twin = byId.get(id);
    if (twin !== undefined) {
      modelAt.set(m.id, twin);
      models[twin].labels = [...new Set([...models[twin].labels, ...m.aliases])];
      continue;
    }
    byId.set(id, models.length);
    modelAt.set(m.id, models.length);
    models.push({
      id,
      name: m.name,
      lab: labs.get(m.labId) ?? m.labId,
      ...(m.releaseDate ? { released: m.releaseDate } : {}),
      ...(m.openWeights !== undefined ? { openWeights: m.openWeights } : {}),
      labels: m.aliases,
    });
  }
  const scores: OpenScore[] = [];
  for (const o of s.observations) {
    const b = at.get(o.benchmarkId);
    if (b === undefined || inferredObservation(o)) continue;
    const v = variants.get(o.variantId),
      model = known.get(v?.modelId ?? o.variantId.split("@")[0]),
      m = model && modelAt.get(model.id),
      h = host(o.sourceUrl);
    if (m === undefined || (h && h !== host(boards[b].url) && !OPEN_SOURCES[h] && !NEUTRAL_HOSTS.has(h))) continue;
    const effort = v?.effort && v.effort !== "default" ? v.effort : undefined,
      first = seen?.get(o.benchmarkId)?.get(model!.id);
    scores.push({
      b,
      m,
      v: o.value,
      ...(effort ? { e: effort } : {}),
      ...(o.harness ? { h: o.harness } : {}),
      ...(o.ci ? { ci: o.ci } : {}),
      ...(o.costUsd != null ? { usd: o.costUsd } : {}),
      ...(o.durationSec != null ? { sec: o.durationSec } : {}),
      ...(o.outputTokens != null ? { tokens: o.outputTokens } : {}),
      ...(first ? { first } : {}),
      ...(o.sourceUrl && o.sourceUrl !== boards[b].url ? { src: o.sourceUrl } : {}),
    });
  }
  return { version: 1, generatedAt: s.generatedAt, date: s.date, benchmarks, models, scores };
}
