import { categoryName, categoryOrder } from "@/data/categories";
import type { Catalog } from "./search-catalog";
import type { SearchModel } from "./search-needs";

/** Head to head over the benchmarks every one of these models took: how many each is alone in winning, as the compare page counts them. */
export function headToHead(
  catalog: Catalog,
  ids: string[],
): { shared: number; tied: number; wins: Map<string, number> } {
  const wins = new Map(ids.map((id) => [id, 0]));
  let shared = 0,
    tied = 0;
  if (ids.length < 2) return { shared, tied, wins };
  for (const b of catalog.boards) {
    const values = ids.map((id) => catalog.result(b, id));
    if (!values.every((v): v is number => v != null)) continue;
    shared++;
    const top = b.lower ? Math.min(...values) : Math.max(...values),
      first = values.indexOf(top);
    if (values.lastIndexOf(top) !== first) tied++;
    else wins.set(ids[first], wins.get(ids[first])! + 1);
  }
  return { shared, tied, wins };
}

/** A lead smaller than this, in points of standing, is not worth naming. */
const LEAD = 2;
/** The categories each model stands highest in among these, widest lead first. One model alone gets its own best categories. */
export function leadsIn(models: SearchModel[]): Map<string, string[]> {
  const out = new Map<string, { name: string; by: number; order: number }[]>(models.map((m) => [m.id, []]));
  const cats = Object.keys(models[0]?.cats ?? {}).filter((c) => models.every((m) => m.cats?.[c] != null));
  for (const c of cats) {
    const order = [...models].sort((a, b) => b.cats![c] - a.cats![c]),
      by = models.length > 1 ? order[0].cats![c] - order[1].cats![c] : order[0].cats![c];
    if (models.length === 1 || by >= LEAD)
      out.get(order[0].id)!.push({ name: categoryName(c).split(" & ")[0], by, order: categoryOrder(c) });
  }
  return new Map(
    [...out].map(([id, list]) => [id, list.sort((a, b) => b.by - a.by || a.order - b.order).map((x) => x.name)]),
  );
}

/** The middle value of what the ranking's current models have, for a model with nothing beside it yet. */
export function middle(models: SearchModel[], of: (m: SearchModel) => number | undefined): number | undefined {
  const v = models
    .flatMap((m) => {
      const x = m.rank != null ? of(m) : undefined;
      return x != null ? [x] : [];
    })
    .sort((a, b) => a - b);
  return v.length ? v[v.length >> 1] : undefined;
}

/** "opus vs astra, sonnet": the models already settled, and what is still being typed after the last "vs" or comma. */
export function splitVersus(query: string): { before: string[]; typing: string } {
  const parts = query.split(/\s+(?:vs\.?|versus|against|or|and)\s+|\s*,\s*/i);
  return {
    before: parts
      .slice(0, -1)
      .map((p) => p.trim())
      .filter(Boolean),
    typing: parts.at(-1)!.trimStart(),
  };
}
