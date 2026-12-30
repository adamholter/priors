import type { Range, Rect, ZoomBox, ZoomScale } from "../chart-zoom";

/** Pixel and data math behind the phone chart's gestures. Pure, so it is tested without a chart. */
export type Pt = { x: number; y: number };
export type PxBox = { x0: number; y0: number; x1: number; y1: number };

/** A finger that moved less than this is still a tap or a hold. */
export const SLOP = 9;
/** A thumb scrolling the page leans up to about 30 degrees off straight up; a swipe that leans further is drawing a box. */
const TILT = 0.65;
/** A press this long arms a box in any direction. Shorter than the browser's own long press (about 500ms), which would take the finger over. */
export const HOLD_MS = 240;
/** How far from a dot a tap still means that dot. */
export const TAP_REACH = 28;
/** With nothing open a tap reaches further: people tap a model's name, or near a dot, and a tap that did nothing looked broken. With a reading open it closes it instead. */
export const FIRST_TAP_REACH = 96;

export const clampTo = (p: Pt, g: Rect): Pt => ({
  x: Math.min(g.x + g.width, Math.max(g.x, p.x)),
  y: Math.min(g.y + g.height, Math.max(g.y, p.y)),
});
export const pxBox = (a: Pt, b: Pt, g: Rect): PxBox => {
  const p = clampTo(a, g),
    q = clampTo(b, g);
  return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) };
};

/** What a moving finger is doing: still pressing, drawing a box, or scrolling the page. `free` charts (full screen, Select on) have no page to scroll. */
export function intent(from: Pt, to: Pt, armed: boolean, free: boolean): "press" | "box" | "scroll" {
  const dx = Math.abs(to.x - from.x),
    dy = Math.abs(to.y - from.y);
  if (Math.max(dx, dy) < SLOP) return "press";
  return armed || free || dx > dy * TILT ? "box" : "scroll";
}

/** Index of the dot nearest to `p`, or -1 when none is within reach. */
export function nearest(p: Pt, dots: (Pt | null)[], reach = TAP_REACH): number {
  let best = -1,
    d = reach;
  dots.forEach((q, i) => {
    if (!q) return;
    const e = Math.hypot(q.x - p.x, q.y - p.y);
    if (e < d) {
      d = e;
      best = i;
    }
  });
  return best;
}

/** The corner of `b` under a finger, as the opposite corner (which stays put while this one is dragged). */
export function grabCorner(p: Pt, b: PxBox, reach = 24): Pt | null {
  const at = [
    { x: b.x0, y: b.y0, ox: b.x1, oy: b.y1 },
    { x: b.x1, y: b.y0, ox: b.x0, oy: b.y1 },
    { x: b.x0, y: b.y1, ox: b.x1, oy: b.y0 },
    { x: b.x1, y: b.y1, ox: b.x0, oy: b.y0 },
  ];
  const i = nearest(p, at, reach);
  return i < 0 ? null : { x: at[i].ox, y: at[i].oy };
}

const fwd = (v: number, s: ZoomScale) => (s === "log" ? Math.log10(v) : v);
const inv = (v: number, s: ZoomScale) => (s === "log" ? 10 ** v : v);

/** One axis of a pinch: `lo`..`hi` drawn from `p0` to `p1`, two fingers that went from `a`,`b` to `a2`,`b2` on it. The data under the fingers' midpoint follows it. */
function pinchAxis(
  r: Range,
  s: ZoomScale,
  p0: number,
  p1: number,
  from: number,
  to: number,
  k: number,
  home: Range,
): Range {
  const lo = fwd(r[0], s),
    hi = fwd(r[1], s),
    hlo = fwd(home[0], s),
    hhi = fwd(home[1], s),
    full = hhi - hlo;
  const anchor = lo + ((from - p0) / (p1 - p0)) * (hi - lo),
    span = Math.min(full, Math.max(full / 40, (hi - lo) / k));
  let a = anchor - ((to - p0) / (p1 - p0)) * span;
  a = Math.min(hhi - span, Math.max(hlo, a));
  return [inv(a, s), inv(a + span, s)];
}
/** The window a pinch leads to: both axes scale by the fingers' spread and move with their midpoint, never past the whole chart (`home`). */
export function pinchBox(
  start: ZoomBox,
  from: [Pt, Pt],
  to: [Pt, Pt],
  g: Rect,
  home: ZoomBox,
  scale: ZoomScale,
): ZoomBox {
  const spread = (p: [Pt, Pt]) => Math.max(20, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)),
    mid = (p: [Pt, Pt]) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
  const k = spread(to) / spread(from),
    m = mid(from),
    n = mid(to);
  return {
    x: pinchAxis(start.x, scale, g.x, g.x + g.width, m.x, n.x, k, home.x),
    y: pinchAxis(start.y, "linear", g.y + g.height, g.y, m.y, n.y, k, home.y),
  };
}
/** Within 3% of the whole chart on both axes counts as zoomed back out. */
export function isHome(b: ZoomBox, home: ZoomBox, scale: ZoomScale) {
  const share = (r: Range, h: Range, s: ZoomScale) => (fwd(r[1], s) - fwd(r[0], s)) / (fwd(h[1], s) - fwd(h[0], s));
  return share(b.x, home.x, scale) > 0.97 && share(b.y, home.y, "linear") > 0.97;
}
/** The smallest window around some points, a little wider than they are; a single value gets a sliver so the axis has a span. */
export function boundsOf(pts: Pt[], scale: ZoomScale): ZoomBox | null {
  if (!pts.length) return null;
  const range = (vs: number[], s: ZoomScale): Range => {
    const f = vs.map((v) => fwd(v, s)),
      lo = Math.min(...f),
      hi = Math.max(...f),
      d = Math.max((hi - lo) * 0.08, s === "log" ? 0.05 : Math.abs(hi) * 0.02 || 1);
    return [inv(lo - d, s), inv(hi + d, s)];
  };
  return {
    x: range(
      pts.map((p) => p.x),
      scale,
    ),
    y: range(
      pts.map((p) => p.y),
      "linear",
    ),
  };
}
