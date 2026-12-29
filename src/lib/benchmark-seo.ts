import type { Benchmark, Snapshot } from "@/data/types";
import { inferredObservation } from "@/engine";
import { COLLECTORS } from "./benchmark-groups";
import { formatBenchValue } from "./benchmark-format";
import type { benchmarkStanding } from "./og-benchmark";

/** What people type for a benchmark whose name here says it another way. The first one goes in the page's title. */
const KNOWN_AS: Record<string, string[]> = {
  "aa-humanitys-last-exam": ["HLE"],
  "hle-text-only": ["HLE"],
  "aa-gdpval-aa": ["GDPval"],
  "aa-artificial-analysis-long-context-reasoning": ["Artificial Analysis Long Context Reasoning"],
};
const TITLE_MAX = 60,
  DESCRIPTION_MAX = 160,
  SUFFIX = " · Priors".length;

/** The name spelled out: "AA Intelligence Index" is searched as "Artificial Analysis Intelligence Index". */
export const searchName = (b: Pick<Benchmark, "name">) =>
  b.name.replace(/\bAA (?=(?:Intelligence|Cyber|Openness)\b)/, "Artificial Analysis ");

/** Other names for the same benchmark, for structured data. */
export function otherNames(b: Pick<Benchmark, "id" | "name" | "shortName">): string[] {
  const latin = b.name.replace(/τ/g, "tau").replace(/²/g, "2").replace(/³/g, "3");
  return [...new Set([searchName(b), ...(KNOWN_AS[b.id] ?? []), ...(b.shortName ? [b.shortName] : []), latin])].filter(
    (n) => n !== b.name,
  );
}

/** "ARC-AGI-3 benchmark leaderboard". A name that already says what it is ("ClockBench", "MMLU Index") goes without the word, and so does a measure that is no benchmark. */
export function benchmarkTitle(b: Pick<Benchmark, "id" | "name" | "category">): string {
  const short = KNOWN_AS[b.id]?.[0],
    name = searchName(b),
    known = short && !name.includes(short) && short.length < 8 ? `${name} (${short})` : name;
  const said = /bench|index|exam|arena|\belo\b/i.test(name) || ["speed", "cost", "reliability"].includes(b.category),
    full = `${known} benchmark leaderboard`;
  return said || full.length + SUFFIX > TITLE_MAX ? `${known} leaderboard` : full;
}

/** People search "Claude Opus 5.6"; the site calls it Opus 5.6. */
export const modelTitle = (m: { id: string; name: string }) =>
  `${m.id.startsWith("claude-") && !m.name.startsWith("Claude") ? "Claude " : ""}${m.name} benchmarks and cost`;

const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The description a search result shows: who leads, by how much and how many models are ranked, in the longest form that fits. */
export function benchmarkSearchDescription(b: Benchmark, s: ReturnType<typeof benchmarkStanding>): string {
  const top = (s?.best ?? []).flatMap((r) => {
    const raw = r.values[0]?.raw;
    return raw == null ? [] : [{ name: r.model.name, value: formatBenchValue(b, raw) }];
  });
  const name = searchName(b),
    cut = (text: string) =>
      text.length <= DESCRIPTION_MAX ? text : `${text.slice(0, DESCRIPTION_MAX - 1).replace(/[\s,;:.]+\S*$/, "")}…`;
  if (!s || !top.length) return cut(`${name}: ${b.description}`);
  const board = `the ${name} leaderboard`,
    tied = top.filter((x) => x.value === top[0].value),
    models = `${s.models} AI model${s.models === 1 ? "" : "s"} ranked`;
  const leads =
    tied.length > 1
      ? [
          `${
            tied.length > 3
              ? `${tied
                  .slice(0, 2)
                  .map((x) => x.name)
                  .join(", ")} and ${tied.length - 2} others`
              : list(tied.map((x) => x.name))
          } tie for first on ${board} at ${top[0].value}.`,
        ]
      : [3, 2, 1].map(
          (n) =>
            `${top[0].name} leads ${board} at ${top[0].value}${n > 1 && top.length > 1 ? `, ahead of ${list(top.slice(1, n).map((x) => `${x.name} (${x.value})`))}` : ""}.`,
        );
  const counts = [...(s.costed.length ? [`${models} by score and cost per task.`] : []), `${models}.`];
  const about = b.description.match(/^.*?[.!?](?=\s|$)/)?.[0];
  for (const lead of leads)
    for (const count of counts)
      for (const more of about ? [` ${about}`, ""] : [""]) {
        const text = `${lead} ${count}${more}`;
        if (text.length <= DESCRIPTION_MAX) return text;
      }
  return cut(`${leads.at(-1)} ${models}.`);
}

/**
 * The page search engines should keep for a benchmark. A dashboard's copy of a board that is also here from its own site has the same name
 * and nearly the same rows, so the two compete in search: the copy points to the original.
 */
export function primaryBenchmark<B extends Pick<Benchmark, "name" | "sourceId" | "proxy">>(benchmarks: B[], b: B): B {
  return COLLECTORS.has(b.sourceId)
    ? (benchmarks.find((x) => x.name === b.name && !x.proxy && !COLLECTORS.has(x.sourceId)) ?? b)
    : b;
}

export interface BenchmarkLink {
  id: string;
  name: string;
  value: string;
}
/** Every benchmark with a published result for a model, and its best one: the list a search engine reads, since a visitor's loads when its tab opens. */
export function benchmarkLinks(snapshot: Snapshot, modelId: string): BenchmarkLink[] {
  const best = new Map<string, number>(),
    at = new Map(snapshot.benchmarks.map((b) => [b.id, b]));
  for (const o of snapshot.observations) {
    const b = at.get(o.benchmarkId);
    if (!b || b.proxy || inferredObservation(o) || o.variantId.split("@")[0] !== modelId) continue;
    const was = best.get(b.id);
    if (was === undefined || (b.higherIsBetter ? o.value > was : o.value < was)) best.set(b.id, o.value);
  }
  return snapshot.benchmarks
    .flatMap((b) => {
      const v = best.get(b.id);
      return v === undefined ? [] : [{ id: b.id, name: b.name, value: formatBenchValue(b, v) }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
