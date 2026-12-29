/** The ranking page's own arithmetic, apart from the drawing so it can be tested: matchup drags, the review list's geometry and the search view's lines. */
import type { FitUpdate } from "./optimizer";

/** A matchup drag votes once it has travelled this far toward a model; releasing earlier cancels. */
export const SWIPE = 72;
/** A drag's travel toward either model: its sideways part, or nothing when it is mostly up or down (that is a scroll). */
export const alongX = (dx: number, dy: number) => (Math.abs(dx) > Math.abs(dy) ? dx : 0);
/** Which model a drag leans toward, and how far it is toward choosing it (0 to 1). */
export function dragLean(travel: number | null): { lean: "left" | "right" | null; pull: number } {
  if (travel === null || Math.abs(travel) <= 8) return { lean: null, pull: 0 };
  return { lean: travel < 0 ? "left" : "right", pull: Math.min(1, Math.abs(travel) / SWIPE) };
}
/** A name's size step in a matchup half: long names set smaller, so a half never cuts one off. */
export const nameStep = (name: string) => (name.length > 32 ? "longer" : name.length > 20 ? "long" : undefined);

/** The ids in the order first seen, kept to the ones still listed. Rows drawn in this order and placed by transform keep their DOM node, so every move animates. */
export function seenOrder(seen: string[], ids: string[]) {
  const fresh = ids.filter((id) => !seen.includes(id));
  const all = fresh.length ? [...seen, ...fresh] : seen;
  return { seen: all, shown: all.filter((id) => ids.includes(id)) };
}
/** One height for every row of a list: its usual one, or the tallest name plus its breathing room, so a long name never spills into the next row. */
export const rowHeight = (names: number[], base: number, pad: number) =>
  Math.max(base, ...names.map((h) => Math.ceil(h) + pad));

/** A list laid out top to bottom, then down the next column. `width` is the whole list's. */
export interface ListGeometry {
  cols: number;
  row: number;
  gap: number;
  width: number;
}
const perColumn = (n: number, cols: number) => Math.ceil(n / cols);
const columnStep = (g: ListGeometry) => (g.width + g.gap) / g.cols;
export function homeOf(index: number, n: number, g: ListGeometry) {
  const per = perColumn(n, g.cols);
  return { x: Math.floor(index / per) * columnStep(g), y: (index % per) * g.row };
}
/** Where a dragged row may be (a little past either end) and the place it would drop into. */
export function dragTo(x: number, y: number, n: number, g: ListGeometry) {
  const per = perColumn(n, g.cols),
    step = columnStep(g);
  const cx = Math.max(0, Math.min((g.cols - 1) * step, x)),
    cy = Math.max(-8, Math.min((per - 1) * g.row + 8, y));
  const index = Math.round(cx / step) * per + Math.max(0, Math.min(per - 1, Math.round(cy / g.row)));
  return { x: cx, y: cy, index: Math.max(0, Math.min(n - 1, index)) };
}
/** How far an arrow key moves a row: up and down one place, left and right a whole column. */
export function keyStep(key: string, n: number, cols: number) {
  if (key === "ArrowUp") return -1;
  if (key === "ArrowDown") return 1;
  if (cols < 2) return 0;
  return key === "ArrowLeft" ? -perColumn(n, cols) : key === "ArrowRight" ? perColumn(n, cols) : 0;
}

/** The lineup in the order the mix ranks it right now; models it has no score for keep their place at the end. */
export function liveOrder(order: string[], ranking: { modelId: string }[] | undefined) {
  if (!ranking?.length) return order;
  const ranked = ranking.map((r) => r.modelId).filter((id) => order.includes(id));
  return [...ranked, ...order.filter((id) => !ranked.includes(id))];
}
/** How many models sit where the visitor put them. Nothing counts before the search's first ranking. */
export function placedCount(update: Pick<FitUpdate, "ranking"> | null, wanted: string[]) {
  return update ? liveOrder(wanted, update.ranking).filter((id, i) => wanted[i] === id).length : 0;
}
/** A line from the visitor's order to the fit's: nothing to say yet, level (in the place they gave it), or somewhere else. */
export const lineState = (ranked: boolean, wanted: number, live: number) =>
  !ranked ? "idle" : wanted === live ? "matched" : "off";
export const slopePath = (from: number, to: number) => `M0 ${from} C 45 ${from}, 55 ${to}, 100 ${to}`;

/** Every test the search can use for this lineup: lit when it is in the mix, stronger with more weight, ringed while the search tries it. */
export function testsOf(update: Pick<FitUpdate, "weights" | "log"> | null, benchmarks: { id: string; name: string }[]) {
  const weights = update?.weights ?? {},
    total = Object.values(weights).reduce((n, w) => n + Math.max(0, w), 0) || 1;
  const max = Math.max(0.0001, ...Object.values(weights)) / total;
  const trying = benchmarks.find((b) => update?.log.endsWith(` ${b.id}`))?.id;
  return benchmarks.map((b) => {
    const share = Math.max(0, weights[b.id] ?? 0) / total;
    return { ...b, lit: share > 0, level: share / max, trying: trying === b.id };
  });
}
