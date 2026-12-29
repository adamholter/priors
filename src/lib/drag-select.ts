type Box = { top: number; bottom: number; left: number; right: number };

/** The row under the point, or the closest one: the pointer can run ahead of the list or beside it. */
export function nearestRow(rows: Box[], x: number, y: number): number {
  let best = -1,
    low = Infinity;
  rows.forEach((r, i) => {
    const dx = Math.max(r.left - x, 0, x - r.right),
      dy = Math.max(r.top - y, 0, y - r.bottom),
      d = dx * dx + dy * dy;
    if (d < low) {
      low = d;
      best = i;
    }
  });
  return best;
}

/** Both ends included, in list order, whichever way the drag went. */
export const rowsBetween = (ids: string[], a: number, b: number) => ids.slice(Math.min(a, b), Math.max(a, b) + 1);

const EDGE = 24,
  FASTEST = 0.9;
/** Pixels to scroll per millisecond with the pointer at `y`: none inside the box, faster the further past its edge (about 5 rows a second on it). */
export function edgeScroll(y: number, box: { top: number; bottom: number }): number {
  const past = y < box.top + EDGE ? y - box.top - EDGE : y > box.bottom - EDGE ? y - box.bottom + EDGE : 0;
  return Math.sign(past) * Math.min(FASTEST, Math.abs(past) / 130);
}
