import type { MetricPoint } from "./metrics";

/** Non-dominated marks: nothing is both better on x and higher on score. */
export function frontierOf(pts: MetricPoint[], better: "lower" | "higher") {
  const sorted = [...pts].sort((a, b) => (better === "lower" ? a.x - b.x : b.x - a.x) || b.r.score - a.r.score);
  const out: MetricPoint[] = [];
  let best = -Infinity;
  for (const p of sorted)
    if (p.r.score > best) {
      out.push(p);
      best = p.r.score;
    }
  return out.sort((a, b) => a.x - b.x);
}

const byScore = (pts: MetricPoint[], better: "lower" | "higher") =>
  [...pts].sort((a, b) => b.r.score - a.r.score || (better === "lower" ? a.x - b.x : b.x - a.x));

/** A default view never shows fewer models than this. A frontier can be four models long when one lab's plans are the cheapest at every score. */
export const MIN_MODELS = 12;

/** Adds the next best models by score, from rows in rank order, until `shown` has `MIN_MODELS`. */
export function fillModels(shown: Set<string>, ranked: Iterable<{ model: { id: string } }>) {
  for (const r of ranked) {
    if (shown.size >= MIN_MODELS) break;
    shown.add(r.model.id);
  }
  return shown;
}

/**
 * Qualify whole models. A single effort on the frontier is enough. Include the
 * highest-scoring model from each of the top three labs and any explicit stars.
 * The input already reflects pricing, the index and enabled reasoning efforts.
 */
export function qualifyingModelIds(pts: MetricPoint[], better: "lower" | "higher", keep: string[] = []): Set<string> {
  // The line needs one point per coordinate, but every model tied there qualifies.
  const frontier = new Map(frontierOf(pts, better).map((p) => [p.x, p.r.score]));
  const shown = new Set(keep.map((id) => id.split("@")[0]));
  for (const p of pts) if (frontier.get(p.x) === p.r.score) shown.add(p.r.model.id);

  const labs = new Set<string>();
  for (const p of byScore(pts, better)) {
    const lab = p.r.model.labId;
    if (labs.has(lab)) continue;
    labs.add(lab);
    shown.add(p.r.model.id);
    if (labs.size === 3) break;
  }
  return shown;
}

/** The models a chart opens on: the ones that qualify, then the next best scores up to `MIN_MODELS`. */
export function focusModelIds(pts: MetricPoint[], better: "lower" | "higher", keep: string[] = []): Set<string> {
  return fillModels(
    qualifyingModelIds(pts, better, keep),
    byScore(pts, better).map((p) => p.r),
  );
}

export function focusPoints(pts: MetricPoint[], better: "lower" | "higher", keep: string[] = []): MetricPoint[] {
  const models = focusModelIds(pts, better, keep);
  return pts.filter((p) => models.has(p.r.model.id));
}
