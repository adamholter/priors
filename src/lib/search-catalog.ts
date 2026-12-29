import type { SearchFacts, BoardFact } from "./search-facts";
import type { SearchLab, SearchModel } from "./search-needs";
import { searchNames } from "./site-search";

type Names = ReturnType<typeof searchNames>;
/** What `/api/search` sends. */
export interface SearchIndex {
  models: {
    id: string;
    name: string;
    lab: string;
    labId?: string;
    rank?: number;
    score?: number;
    old?: true;
    aka: string[];
  }[];
  benchmarks: { id: string; name: string; short?: string; category: string }[];
  labs?: { id: string; name: string; color?: string; rank?: number; aka: string[] }[];
  profiles?: { handle: string; name: string; aka?: string[] }[];
  plans?: { seller: string; sellerName: string; plan: string }[];
}
export interface CatalogLab extends SearchLab {
  name: string;
  color?: string;
  rank?: number;
}
export interface CatalogBenchmark {
  id: string;
  name: string;
  short?: string;
  category: string;
  names: Names;
  board?: BoardFact;
  /** How many current models it measured. An old board has hundreds of results and says nothing about today's. */ reach: number;
}
/** Everything the search bar looks through: the names of `/api/search` joined to the numbers of `/api/search/facts`, names prepared once. */
export interface Catalog {
  models: SearchModel[];
  byId: Map<string, SearchModel>;
  labs: CatalogLab[];
  colors: Map<string, string | undefined>;
  benchmarks: CatalogBenchmark[];
  people: { handle: string; name: string; names: Names }[];
  plans: { seller: string; sellerName: string; plan: string; names: Names }[];
  /** A model's best result on a benchmark. */
  result: (board: BoardFact, id: string) => number | undefined;
  /** Benchmarks that count in a head to head. */
  boards: BoardFact[];
  mix: string;
  date: string;
}

/** How well a query fits a benchmark. An older version's id is often the bare name ("automationbench" is v1.0): no reader sees ids, so that is not the exact name. */
export const boardFit = (match: (names: Names) => number, b: Pick<CatalogBenchmark, "names" | "board">) => {
  const s = match(b.names);
  return s === 5 && !b.board?.counts ? 4 : s;
};
/** Of benchmarks a name fits equally: a current one before an older version or a sub-board, then the one that measured most of today's models. */
export const boardOrder = (
  a: Pick<CatalogBenchmark, "name" | "board" | "reach">,
  b: Pick<CatalogBenchmark, "name" | "board" | "reach">,
) => Number(!!b.board?.counts) - Number(!!a.board?.counts) || b.reach - a.reach || a.name.length - b.name.length;

export function catalogOf(index: SearchIndex, facts: SearchFacts): Catalog {
  const at = new Map(facts.models.map((m, i) => [m.id, i])),
    boards = new Map(facts.boards.map((b) => [b.id, b]));
  const models = index.models.map((m): SearchModel => ({
    ...(at.has(m.id) ? facts.models[at.get(m.id)!] : { id: m.id }),
    name: m.name,
    lab: m.lab,
    labId: m.labId ?? m.lab,
    ...(m.old ? { old: true as const } : {}),
    names: searchNames(m.name, ...m.aka),
  }));
  const read = new Map<BoardFact, Map<number, number>>(),
    current = new Set(facts.models.flatMap((m, i) => (m.rank ? [i] : [])));
  const reach = (b?: BoardFact) => b?.r.reduce((n, i, k) => (k % 2 || !current.has(i) ? n : n + 1), 0) ?? 0;
  return {
    models,
    byId: new Map(models.map((m) => [m.id, m])),
    labs: (index.labs ?? []).map((l) => ({
      id: l.id,
      name: l.name,
      color: l.color,
      rank: l.rank,
      names: searchNames(l.name, ...l.aka),
    })),
    colors: new Map(index.labs?.map((l) => [l.id, l.color])),
    benchmarks: index.benchmarks.map((b) => ({
      ...b,
      names: searchNames(b.name, b.short, b.id),
      reach: reach(boards.get(b.id)),
      ...(boards.has(b.id) ? { board: boards.get(b.id) } : {}),
    })),
    people: (index.profiles ?? []).map((p) => ({ ...p, names: searchNames(p.name, p.handle, ...(p.aka ?? [])) })),
    plans: (index.plans ?? []).map((p) => ({ ...p, names: searchNames(p.plan, `${p.sellerName} ${p.plan}`) })),
    result: (board, id) => {
      let rows = read.get(board);
      if (!rows) {
        rows = new Map();
        for (let i = 0; i < board.r.length; i += 2) rows.set(board.r[i], board.r[i + 1]);
        read.set(board, rows);
      }
      const i = at.get(id);
      return i == null ? undefined : rows.get(i);
    },
    boards: facts.boards.filter((b) => b.counts),
    mix: facts.mix,
    date: facts.date,
  };
}
/** A benchmark by its id. */
export const benchmarkOf = (c: Catalog, id: string): CatalogBenchmark | undefined =>
  c.benchmarks.find((b) => b.id === id);
