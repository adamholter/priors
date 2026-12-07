import type { RankedVariant } from "./index";

/** A model's line: its lab and its name with the version number blanked, so "GPT-6.1 Sol" and "GPT-6 Sol" share one. */
const VERSION = /(?<![\w.])(\d{1,2})(?:\.(\d{1,2}))?(?![\w.])/;

export function modelLine(labId: string, name: string): { key: string; version: number } | undefined {
  const m = VERSION.exec(name);
  if (!m) return undefined;
  return { key: `${labId}|${name.replace(VERSION, "#").toLowerCase()}`, version: Number(m[1]) + Number(m[2] ?? 0) / 100 };
}

/**
 * Models a default view leaves out: an older version of a line that a newer version has replaced and that
 * sits off the cost-vs-score frontier (none of its efforts is on it), so showing it only adds clutter.
 * Same lab, same name apart from the version number, and the newer one is no older by release date.
 * A model with no measured cost cannot be placed on that frontier, so it is judged by score alone: it goes when a newer
 * version scores at least as well (Artificial Analysis prices only the models it has run its current index on).
 * `keep` (highlighted models) is never dropped.
 */
export function supersededModelIds(ranked: RankedVariant[], keep: Iterable<string> = []): Set<string> {
  const kept = new Set(keep);
  const onFrontier = new Set(ranked.filter((r) => r.onFrontier).map((r) => r.model.id));
  const hasCost = new Set(ranked.filter((r) => r.costUsd != null).map((r) => r.model.id));
  const best = new Map<string, number>();
  for (const r of ranked) best.set(r.model.id, Math.max(best.get(r.model.id) ?? -Infinity, r.score));
  const lines = new Map<string, Map<string, { version: number; releaseDate?: string }>>();
  for (const r of ranked) {
    const line = modelLine(r.model.labId, r.model.name);
    if (!line) continue;
    (lines.get(line.key) ?? lines.set(line.key, new Map()).get(line.key)!).set(r.model.id, { version: line.version, releaseDate: r.model.releaseDate });
  }
  const out = new Set<string>();
  for (const members of lines.values()) {
    for (const [id, me] of members) {
      if (kept.has(id) || onFrontier.has(id)) continue;
      const replaced = [...members].some(([other, o]) => o.version > me.version && (!o.releaseDate || !me.releaseDate || o.releaseDate >= me.releaseDate)
        && (hasCost.has(id) || best.get(other)! >= best.get(id)!));
      if (replaced) out.add(id);
    }
  }
  return out;
}

interface Priced { id: string; score: number; cost: number }
/** How many other models score at least as well for no more (strictly better on one). */
const beatenBy = (pool: Priced[], me: Priced) => new Set(pool.filter((o) => o.id !== me.id && o.score >= me.score && o.cost <= me.cost && (o.score > me.score || o.cost < me.cost)).map((o) => o.id)).size;

/**
 * Models the data page's default view leaves out (Adam, 2026-12-07): those beaten on both score and cost per task by two or more
 * other models. A model on the cost frontier at any effort, or beaten by just one, stays. A model the index cannot price is judged by
 * `fallbackCost` (Artificial Analysis's cost to run its index, the widest measure) among the models that has; one with neither cost
 * cannot be shown to be near the frontier, so it goes too. Scores are unchanged, and `keep` (highlighted models) is never dropped.
 */
export function outclassedModelIds(ranked: RankedVariant[], fallbackCost: (r: RankedVariant) => number | undefined, keep: Iterable<string> = []): Set<string> {
  const fewest = new Map<string, number>();
  const judge = (pool: Priced[], only?: (id: string) => boolean) => {
    for (const p of pool) if (!only || only(p.id)) fewest.set(p.id, Math.min(fewest.get(p.id) ?? Infinity, beatenBy(pool, p)));
  };
  const primary = ranked.flatMap((r) => (r.costUsd != null ? [{ id: r.model.id, score: r.score, cost: r.costUsd }] : []));
  judge(primary);
  const priced = new Set(primary.map((p) => p.id));
  judge(ranked.flatMap((r) => { const cost = fallbackCost(r); return cost != null ? [{ id: r.model.id, score: r.score, cost }] : []; }), (id) => !priced.has(id));
  const kept = new Set(keep);
  return new Set(ranked.map((r) => r.model.id).filter((id) => !kept.has(id) && !((fewest.get(id) ?? Infinity) <= 1)));
}
