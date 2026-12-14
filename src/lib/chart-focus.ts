import { frontierOf, type ScatterPoint } from "../components/chart/scatter-option";

/**
 * Qualify whole models. A single effort on the frontier is enough. Include the
 * highest-scoring model from each of the top three labs and any explicit stars.
 * The input already reflects pricing, the index and enabled reasoning efforts.
 */
export function focusModelIds(pts: ScatterPoint[], better: "lower" | "higher", keep: string[] = []): Set<string> {
  // The line needs one point per coordinate, but every model tied there qualifies.
  const frontier = new Map(frontierOf(pts, better).map((p) => [p.x, p.r.score]));
  const shown = new Set(keep.map((id) => id.split("@")[0]));
  for (const p of pts) if (frontier.get(p.x) === p.r.score) shown.add(p.r.model.id);

  const labs = new Set<string>();
  const ranked = [...pts].sort((a, b) => b.r.score - a.r.score || (better === "lower" ? a.x - b.x : b.x - a.x));
  for (const p of ranked) {
    const lab = p.r.model.labId;
    if (labs.has(lab)) continue;
    labs.add(lab);
    shown.add(p.r.model.id);
    if (labs.size === 3) break;
  }
  return shown;
}

export function focusPoints(pts: ScatterPoint[], better: "lower" | "higher", keep: string[] = []): ScatterPoint[] {
  const models = focusModelIds(pts, better, keep);
  return pts.filter((p) => models.has(p.r.model.id));
}
