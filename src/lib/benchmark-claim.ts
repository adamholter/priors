import { inferredObservation } from "@/engine";
import type { Benchmark, Snapshot } from "@/data/types";

/** One benchmark as the claim page lists it. */
export interface ClaimItem {
  id: string;
  name: string;
  shortName?: string;
  sourceId: string;
  category: Benchmark["category"];
  categories?: Benchmark["category"][];
  description: string;
  host: string;
  url: string;
  models: number;
  labs: { id: string; name: string; color: string }[];
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/**
 * Every benchmark someone can claim: the directory's list without the category splits, whose page is the main board's, and older
 * versions last. Each with the three labs whose models lead it.
 */
export function claimItems(snapshot: Snapshot): ClaimItem[] {
  const labOf = new Map(snapshot.models.map((m) => [m.id, m.labId])),
    labs = new Map(snapshot.labs.map((l) => [l.id, l]));
  const rows = new Map<string, { value: number; model: string }[]>();
  for (const o of snapshot.observations)
    if (!inferredObservation(o))
      (rows.get(o.benchmarkId) ?? rows.set(o.benchmarkId, []).get(o.benchmarkId)!).push({
        value: o.value,
        model: o.variantId.split("@")[0],
      });
  const older = new Set(
    snapshot.benchmarks.map((b) =>
      b.versionPolicy?.kind === "fresh"
        ? b.versionPolicy.supersedes
        : b.versionPolicy?.kind === "fallback"
          ? b.versionPolicy.fallbackTo
          : undefined,
    ),
  );
  return snapshot.benchmarks
    .filter((b) => rows.has(b.id) && !b.proxy && !b.variantOf)
    .map((b) => {
      const list = [...rows.get(b.id)!].sort((x, y) =>
        b.higherIsBetter === false ? x.value - y.value : y.value - x.value,
      );
      const top = [...new Set(list.map((r) => labOf.get(r.model) ?? ""))]
        .flatMap((id) => {
          const l = labs.get(id);
          return l ? [{ id: l.id, name: l.name, color: l.color }] : [];
        })
        .slice(0, 3);
      return {
        id: b.id,
        name: b.name,
        shortName: b.shortName,
        sourceId: b.sourceId,
        category: b.category,
        ...(b.categories ? { categories: b.categories } : {}),
        description: b.description,
        host: host(b.url),
        url: b.url,
        models: new Set(list.map((r) => r.model)).size,
        labs: top,
      };
    })
    .sort(
      (x, y) =>
        Number(older.has(x.id)) - Number(older.has(y.id)) || x.name.localeCompare(y.name, undefined, { numeric: true }),
    );
}
