/** Squarified treemap (Bruls, Huizing, van Wijk): rectangles by value, kept as close to square as the box allows. Items come largest first. */
export function squarify<T extends { value: number }>(
  items: T[],
  W: number,
  H: number,
): { item: T; x: number; y: number; w: number; h: number }[] {
  const total = items.reduce((s, i) => s + i.value, 0) || 1,
    k = (W * H) / total,
    out: { item: T; x: number; y: number; w: number; h: number }[] = [];
  let x = 0,
    y = 0,
    w = W,
    h = H,
    row: T[] = [];
  const sum = (r: T[]) => r.reduce((s, i) => s + i.value * k, 0);
  const worst = (r: T[], side: number) => {
    const s = sum(r);
    return Math.max(
      ...r.map((i) => {
        const a = i.value * k;
        return Math.max((side * side * a) / (s * s), (s * s) / (side * side * a));
      }),
    );
  };
  const place = (r: T[]) => {
    const s = sum(r);
    if (w >= h) {
      const cw = s / h;
      let yy = y;
      for (const i of r) {
        const ih = (i.value * k) / cw;
        out.push({ item: i, x, y: yy, w: cw, h: ih });
        yy += ih;
      }
      x += cw;
      w -= cw;
    } else {
      const ch = s / w;
      let xx = x;
      for (const i of r) {
        const iw = (i.value * k) / ch;
        out.push({ item: i, x: xx, y, w: iw, h: ch });
        xx += iw;
      }
      y += ch;
      h -= ch;
    }
  };
  for (const item of items) {
    const side = Math.min(w, h);
    if (!row.length || worst([...row, item], side) <= worst(row, side)) row.push(item);
    else {
      place(row);
      row = [item];
    }
  }
  if (row.length) place(row);
  return out;
}
