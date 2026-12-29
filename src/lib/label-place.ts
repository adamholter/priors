/**
 * Names that never collide or clip. Each wanted label tries spots around its mark, near first, then farther out with a leader line.
 * A spot must stay inside the frame, clear of every mark, of fixed boxes and of names already placed. Names that find no spot are
 * left off (hover or tap still names them). The spot used last time is tried first, so names hold still while the view moves.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Mark {
  id: string;
  x: number;
  y: number;
  r: number;
}
export interface Want extends Mark {
  w: number;
  h: number;
}
export interface Placed {
  x: number;
  y: number;
  slot: number;
  leader?: [number, number, number, number];
}

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, -1],
  [0, 1],
  [0.72, -0.72],
  [-0.72, -0.72],
  [0.72, 0.72],
  [-0.72, 0.72],
];
const REACH = [3, 14, 28, 46, 68];

const overlap = (a: Rect, b: Rect, pad = 2) =>
  a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
function crosses(x1: number, y1: number, x2: number, y2: number, r: Rect) {
  for (let i = 1; i < 12; i++) {
    const x = x1 + ((x2 - x1) * i) / 12,
      y = y1 + ((y2 - y1) * i) / 12;
    if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) return true;
  }
  return false;
}

/** An empty spot memory for one chart; the arguments only say what it belongs to. */
export function slotMemory(...owner: unknown[]) {
  void owner;
  return new Map<string, number>();
}

export function placeLabels(
  wants: Want[],
  marks: Mark[],
  blocked: Rect[],
  bounds: Rect,
  memory?: Map<string, number>,
  order: number[] = [0, 1, 2, 3, 4, 5, 6, 7],
): Map<string, Placed> {
  const taken: Rect[] = [...blocked],
    out = new Map<string, Placed>(),
    lines: [number, number, number, number][] = [];
  const spot = (m: Want, slot: number): Placed & { rect: Rect } => {
    const ring = Math.floor(slot / 8),
      [dx, dy] = DIRS[slot % 8],
      d = m.r + REACH[ring];
    const px = m.x + dx * d,
      py = m.y + dy * d;
    const x = dx > 0.1 ? px : dx < -0.1 ? px - m.w : px - m.w / 2,
      y = dy > 0.1 ? py : dy < -0.1 ? py - m.h : py - m.h / 2;
    const rect = { x, y, w: m.w, h: m.h };
    if (ring < 1) return { x, y, slot, rect };
    const ex = Math.max(x, Math.min(m.x, x + m.w)),
      ey = Math.max(y + 3, Math.min(m.y, y + m.h - 3)),
      len = Math.hypot(ex - m.x, ey - m.y) || 1;
    return { x, y, slot, rect, leader: [m.x + ((ex - m.x) / len) * m.r, m.y + ((ey - m.y) / len) * m.r, ex, ey] };
  };
  const fits = (m: Want, s: ReturnType<typeof spot>) => {
    const r = s.rect;
    if (r.x < bounds.x || r.y < bounds.y || r.x + r.w > bounds.x + bounds.w || r.y + r.h > bounds.y + bounds.h)
      return false;
    if (taken.some((t) => overlap(r, t))) return false;
    if (marks.some((k) => k.id !== m.id && overlap(r, { x: k.x - k.r, y: k.y - k.r, w: k.r * 2, h: k.r * 2 }, 1)))
      return false;
    if (lines.some((l) => crosses(...l, r))) return false;
    if (
      s.leader &&
      (taken.some((t) => crosses(...s.leader!, t)) ||
        marks.some(
          (k) => k.id !== m.id && crosses(...s.leader!, { x: k.x - k.r, y: k.y - k.r, w: k.r * 2, h: k.r * 2 }),
        ))
    )
      return false;
    return true;
  };
  const slots = REACH.flatMap((_, ring) => order.map((d) => ring * 8 + d));
  for (const m of wants) {
    const before = memory?.get(m.id);
    const tries = before == null ? slots : [before, ...slots];
    for (const slot of tries) {
      const s = spot(m, slot);
      if (!fits(m, s)) continue;
      out.set(m.id, { x: s.x, y: s.y, slot, leader: s.leader });
      taken.push(s.rect);
      if (s.leader) lines.push(s.leader);
      memory?.set(m.id, slot);
      break;
    }
  }
  return out;
}
