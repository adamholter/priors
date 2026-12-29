type Pixel = { x: number; y: number };
type Box = Pixel & { width: number; height: number };
type Position = Pixel & { align: "left" | "right"; nearby?: boolean };
/** The series draws in priority order, but the projection uses the input order. */
type Anchor = {
  dot: number;
  group?: string;
  score: number;
  rank: number;
  radius: number;
  /** A lab's best model: with no clear slot by any effort, its name takes the nearest free spot, with a leader line back to its best effort. */
  reach?: boolean;
  /** The name. With it on every mark, all names are placed at the first one ECharts visits, in priority order: after a data
   * change ECharts visits the models it already drew before the new ones, and Opus 5.6 lost its name that way (2026-12-21). */
  text?: string;
};

/** Place selected labels in priority order, trying both sides before hiding a crowded label.
 * Labels keep clear of each other and, where a slot allows, of the other marks (`dots`: the marks' pixel
 * positions, when the chart can supply them). `fontPx` is each label's font size: ECharts hands over the label box at the
 * size it had before a size change, so the box is scaled up to the configured size. `placed` hears where each label landed (null when hidden), so a leader line can join it to its dot. Self-contained so standalone HTML exports can use the same function. */
export function scatterLabelLayout(
  width: () => number | undefined,
  height: () => number | undefined,
  visible: boolean[],
  dots?: () => { x: number; y: number }[] | undefined,
  fontPx?: number[],
  placed?: (index: number, at: Position | null) => void,
  /** Names placed by hand in the screenshot editor: where each goes, from its dot, and the room they all take. */
  pins?: {
    at: (index: number) => { dx: number; dy: number } | undefined;
    reserved: () => { x: number; y: number; width: number; height: number }[];
  },
  /** Reuse the original plot's automatic positions only while the screenshot matches it. */
  original?: (index: number) => Position | undefined,
  /** Only automatic model names may change effort. Tags and user placements keep their own dot. */
  automatic?: {
    anchors: Anchor[];
    font: string;
    /** A name's width where there is no canvas (link cards). Without it the names are placed in the order ECharts visits them. */
    measure?: (text: string, px: number) => number;
    /** The "Model names" slider: show only the first `limit` names placed; the rest are still placed (so the shown ones keep
     * their spots as the slider moves) but hidden. */
    limit?: number;
    /** Hears how many automatic names had room, before `limit`. */
    stats?: { fit: number };
    /** The lab color key (ChartKey's CornerKey) sits in the plot corner with the fewest marks; a name moved away from its
     * dot keeps out of it. `rows`: the key's rows; `grid`: the plot's rectangle. */
    key?: { rows: number; grid: () => Box | undefined };
  },
  /** The plot's left edge: a name never runs into the y axis's numbers to its left ("GPT-6.1 Terra" over "30" on a phone, 2026-12-18). */
  minX = 4,
) {
  const anchors = automatic?.anchors;
  // ECharts measures a fallback font when the SVG uses a CSS variable. Resolve
  // the family for canvas too, or even a short name can be over 10px wider.
  const family = automatic?.font.replace(/var\([^)]*\)\s*,?\s*/g, "").trim();
  let ctx: CanvasRenderingContext2D | null | undefined;
  const efforts = new Map<string, number[]>();
  anchors?.forEach(({ group }, i) => {
    if (!group) return;
    const list = efforts.get(group) ?? [];
    list.push(i);
    efforts.set(group, list);
  });
  if (anchors)
    for (const list of efforts.values())
      list.sort((a, b) => anchors[b].score - anchors[a].score || anchors[b].rank - anchors[a].rank);
  // Test both the nearest edge of the text and its center.
  const distance = (d: Pixel, b: Box, center: boolean) => {
    const dx = Math.abs(d.x - b.x - b.width / 2),
      dy = Math.abs(d.y - b.y - b.height / 2);
    return center ? Math.hypot(dx, dy) : Math.hypot(Math.max(0, dx - b.width / 2), Math.max(0, dy - b.height / 2));
  };
  const limit = automatic?.limit,
    stats = automatic?.stats;
  const overlaps = (a: Box, b: Box) =>
    a.x < b.x + b.width + 3 && a.x + a.width + 3 > b.x && a.y < b.y + b.height + 3 && a.y + a.height + 3 > b.y;
  let pixels: Pixel[] | undefined;
  const assigned: { dot: Pixel; name: Box }[] = [];
  const plans = new Map<string, { owner: number; at: Position } | null>();
  // Groups that got a name, in the order they got it (the priority order), for `limit`.
  const named: string[] = [];
  const plan = (group: string, p: { owner: number; at: Position }) => {
    plans.set(group, p);
    named.push(group);
    if (stats) stats.fit = named.length;
  };
  let visited = new Set<number>();
  let occupied: Box[] | null = null;
  // Where the lab color key sits, as ChartKey's emptiestCorner picks it (repeated here: this function must stay self-contained).
  let keyBox: Box[] | undefined;
  const cornerKey = (marks: Pixel[]): Box[] => {
    const g = automatic?.key?.grid(),
      rows = automatic?.key?.rows ?? 0;
    if (!g || rows < 2) return [];
    const kw = 132,
      kh = rows * 18 + 12,
      inset = 12;
    const boxes: Box[] = [
      { x: g.x + inset, y: g.y + inset, width: kw, height: kh },
      { x: g.x + g.width - inset - kw, y: g.y + inset, width: kw, height: kh },
      { x: g.x + inset, y: g.y + g.height - inset - kh, width: kw, height: kh },
    ];
    const count = (b: Box) =>
      marks.filter((m) => m.x > b.x - 6 && m.x < b.x + b.width + 70 && m.y > b.y - 8 && m.y < b.y + b.height + 8)
        .length;
    // ChartKey's order is top left, bottom right, top right, bottom left, skipping the bottom right; the first emptiest wins.
    return [boxes.map((b) => ({ b, n: count(b) })).sort((a, z) => a.n - z.n)[0].b];
  };
  return (p: {
    dataIndex?: number;
    text?: string;
    rect: { x: number; y: number; width: number; height: number };
    labelRect: { x: number; y: number; width: number; height: number };
  }): {
    hideOverlap: boolean;
    x?: number;
    y?: number;
    align?: "left" | "right" | "center";
    verticalAlign?: "middle";
  } => {
    const index = p.dataIndex ?? -1;
    // ECharts may reuse marks in their old traversal order after data changes.
    // A repeated index starts a new pass; a smaller, unseen index does not.
    if (visited.has(index)) {
      occupied = null;
      pixels = undefined;
      assigned.length = 0;
      plans.clear();
      named.length = 0;
      keyBox = undefined;
      if (stats) stats.fit = 0;
      visited = new Set();
    }
    visited.add(index);
    const taken = (occupied ??= pins?.reserved() ?? []);
    const pin = pins?.at(index);
    if (pin) {
      const x = p.rect.x + p.rect.width / 2 + pin.dx,
        y = p.rect.y + p.rect.height / 2 + pin.dy;
      const half = p.labelRect.width / 2,
        tall = Math.max(p.labelRect.height, fontPx?.[index] ?? 0) / 2;
      // The leader runs to the side of the name that faces its dot.
      placed?.(
        index,
        Math.abs(pin.dx) > half
          ? { x: pin.dx > 0 ? x - half : x + half, y, align: pin.dx > 0 ? "left" : "right" }
          : { x: x + 3, y: pin.dy > 0 ? y - tall : y + tall, align: "left" },
      );
      return { x, y, align: "center", verticalAlign: "middle", hideOverlap: false };
    }
    const w = width(),
      h = height(),
      r = p.labelRect;
    const fallback: { hideOverlap: boolean; x?: number; align?: "right" } = { hideOverlap: true };
    if (w && r.x + r.width > w - 4) {
      fallback.x = p.rect.x - 7;
      fallback.align = "right";
    }
    if (!visible[index]) {
      placed?.(index, null);
      return fallback;
    }
    if (original) {
      const at = original(index);
      placed?.(index, at ?? null);
      return at ? { ...at, verticalAlign: "middle", hideOverlap: false } : { x: -10000, y: -10000, hideOverlap: true };
    }
    // The label box can be stale: after the label size is raised ECharts still reports the old, smaller box (a 150% label
    // came through at 100%). Scale it up to the configured font size, which is known. The canvas also measures text with a
    // fallback font that is a few percent narrower than the web font, so the reserve is a little wider than the text.
    const want = (fontPx?.[index] ?? 0) * 1.13,
      grow = want > r.height ? want / r.height : 1;
    // Above about twice the default size the stale box underestimates more, so the reserve widens with it.
    const tw = r.width * grow * (grow > 1.6 ? 1.16 : 1.08),
      th = Math.max(r.height, want);
    pixels ??= dots?.();
    const mine = anchors?.[index]?.group;
    if (anchors && mine) {
      const result = () => {
        const chosen = plans.get(mine);
        const at = chosen?.owner === index && !(limit != null && named.indexOf(mine) >= limit) ? chosen.at : null;
        placed?.(index, at);
        return at
          ? { x: at.x, y: at.y, align: at.align, verticalAlign: "middle" as const, hideOverlap: false }
          : { x: -10000, y: -10000, hideOverlap: true };
      };
      if (plans.has(mine) || !pixels || pixels.length < anchors.length) return result();
      const all = pixels;
      const measure = (words: string | undefined, size: number | undefined) => {
        if (size && words && automatic?.measure) return automatic.measure(words, size);
        if (!family || !size || !words || typeof document === "undefined") return undefined;
        ctx ??= document.createElement("canvas").getContext("2d");
        if (!ctx) return undefined;
        ctx.font = size + "px " + family;
        return ctx.measureText(words).width || undefined;
      };
      const place = (group: string, text: number, th: number) => {
        const padding = Math.max(3, text * 0.04);
        // After the visible marks come offscreen points and samples of the frontier.
        // They obstruct text, but cannot own a name or compete for it.
        const obstacles = all.slice(anchors.length);
        for (const owner of efforts.get(group)!) {
          const a = anchors[owner],
            d = all[a.dot],
            gap = a.radius + 6,
            diag = gap * 0.72;
          if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) continue;
          const up = -gap - th / 2,
            down = -up,
            corner = diag + th / 2;
          for (const [dx, dy] of [
            [gap, 0],
            [-gap - text, 0],
            [-text / 2, up],
            [-text / 2, down],
            [diag, -corner],
            [-diag - text, -corner],
            [diag, corner],
            [-diag - text, corner],
            [-text / 4, up],
            [-text * 0.75, up],
            [-text / 4, down],
            [-text * 0.75, down],
          ]) {
            const name = { x: d.x + dx, y: d.y + dy - th / 2, width: text, height: th };
            const box = { x: name.x - padding, y: name.y - 3, width: text + 2 * padding, height: th + 6 };
            if (box.x < minX || (w && box.x + box.width > w - 4) || box.y < 24 || (h && box.y + box.height > h - 40))
              continue;
            if (taken.some((b) => overlaps(box, b))) continue;
            if (
              obstacles.some((q) => q.x > box.x && q.x < box.x + box.width && q.y > box.y && q.y < box.y + box.height)
            )
              continue;
            const ambiguous = [false, true].some((center) => {
              const limit = distance(d, name, center) + 4;
              if (anchors.some((b) => b.dot !== a.dot && distance(all[b.dot], name, center) <= limit)) return true;
              return assigned.some(
                (prev) =>
                  distance(d, prev.name, center) <= limit ||
                  distance(prev.dot, name, center) <= distance(prev.dot, prev.name, center) + 4,
              );
            });
            if (ambiguous) continue;
            const left = dx + text <= 0;
            const at: Position = { x: name.x + (left ? text : 0), y: d.y + dy, align: left ? "right" : "left" };
            taken.push(box);
            assigned.push({ dot: d, name });
            plan(group, { owner, at: { ...at, nearby: true } });
            return;
          }
        }
        const list = efforts.get(group)!;
        if (list.some((i) => anchors[i].reach)) {
          const owner = list[0],
            d = all[anchors[owner].dot],
            gap = anchors[owner].radius + 6,
            step = Math.max(10, th / 2 + 4);
          const spots: [number, number][] = [];
          for (let k = -16; k <= 16; k++)
            for (let j = 0; j <= 4; j++)
              spots.push([gap + j * step * 2, k * step], [-gap - text - j * step * 2, k * step]);
          spots.sort(
            (p, q) =>
              Math.hypot(p[0] + (p[0] < 0 ? text / 2 : 0), p[1]) - Math.hypot(q[0] + (q[0] < 0 ? text / 2 : 0), q[1]),
          );
          // First keep clear of the dots of models still to be named, so this name does not take the slot beside one of them.
          const corners = (keyBox ??= cornerKey(all.slice(0, anchors.length)));
          const waiting = anchors.flatMap((b) =>
            b.group && b.group !== group && !plans.has(b.group) ? [all[b.dot]] : [],
          );
          if (Number.isFinite(d.x) && Number.isFinite(d.y))
            for (const room of [20, 4])
              for (const [dx, dy] of spots) {
                const name = { x: d.x + dx, y: d.y + dy - th / 2, width: text, height: th };
                const box = { x: name.x - padding, y: name.y - 3, width: text + 2 * padding, height: th + 6 };
                if (
                  box.x < minX ||
                  (w && box.x + box.width > w - 4) ||
                  box.y < 24 ||
                  (h && box.y + box.height > h - 40)
                )
                  continue;
                if (taken.some((b) => overlaps(box, b))) continue;
                if (
                  all.some(
                    (q) =>
                      q.x > box.x - 4 && q.x < box.x + box.width + 4 && q.y > box.y - 4 && q.y < box.y + box.height + 4,
                  )
                )
                  continue;
                if (
                  corners.some(
                    (k) =>
                      box.x < k.x + k.width + 6 &&
                      box.x + box.width + 6 > k.x &&
                      box.y < k.y + k.height + 6 &&
                      box.y + box.height + 6 > k.y,
                  )
                )
                  continue;
                if (
                  waiting.some(
                    (q) =>
                      q.x > box.x - room &&
                      q.x < box.x + box.width + room &&
                      q.y > box.y - room &&
                      q.y < box.y + box.height + room,
                  )
                )
                  continue;
                const left = dx + text <= 0,
                  end = { x: name.x + (left ? text + 3 : -3), y: d.y + dy };
                // The leader line passes no other mark.
                const vx = end.x - d.x,
                  vy = end.y - d.y,
                  len = vx * vx + vy * vy || 1;
                if (
                  anchors.some(({ dot }) => {
                    const q = all[dot];
                    if (Math.hypot(q.x - d.x, q.y - d.y) < gap) return false;
                    const t = Math.max(0, Math.min(1, ((q.x - d.x) * vx + (q.y - d.y) * vy) / len));
                    return Math.hypot(q.x - d.x - t * vx, q.y - d.y - t * vy) < 9;
                  })
                )
                  continue;
                // No `assigned` entry: the leader line, not nearness, says which dot this name belongs to.
                taken.push(box);
                plan(group, {
                  owner,
                  at: { x: name.x + (left ? text : 0), y: d.y + dy, align: left ? "right" : "left" },
                });
                return;
              }
        }
        // Leave the marks and hover targets intact if no effort can own this name clearly.
        plans.set(group, null);
      };
      // Every name in priority order, when each can be measured; otherwise this one, in the order ECharts visits them.
      const widths = new Map<string, { text: number; th: number }>();
      let known = true;
      anchors.forEach((a, i) => {
        if (!a.group || !visible[i] || widths.has(a.group) || plans.has(a.group)) return;
        const wide = measure(a.text, fontPx?.[i]);
        if (wide == null) known = false;
        else widths.set(a.group, { text: wide, th: Math.max(r.height, (fontPx?.[i] ?? 0) * 1.13) });
      });
      if (known) for (const [group, { text, th: tall }] of widths) place(group, text, tall);
      else place(mine, measure(p.text, fontPx?.[index]) ?? r.width * grow, th);
      return result();
    }
    const reserve = tw + 12,
      tall = th + 8;
    const own = { x: p.rect.x + p.rect.width / 2, y: p.rect.y + p.rect.height / 2 };
    // Other marks, not this one (it sits within a few pixels of its own center).
    const others = (pixels ?? []).filter(
      (d) => Number.isFinite(d.x) && Number.isFinite(d.y) && Math.hypot(d.x - own.x, d.y - own.y) > 4,
    );
    const step = Math.max(12, tall / 2);
    const maxSteps = h ? Math.ceil(h / step) : 20;
    const offsets = Array.from({ length: maxSteps * 2 + 1 }, (_, i) =>
      i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? -1 : 1) * step,
    );
    for (const clear of [true, false])
      for (const dy of offsets)
        for (const right of [true, false]) {
          const x = right ? p.rect.x + p.rect.width + 7 : p.rect.x - 7;
          const y = p.rect.y + p.rect.height / 2 + dy;
          const box = { x: right ? x - 6 : x - tw - 6, y: y - tall / 2, width: reserve, height: tall };
          if (box.x < minX || (w && box.x + box.width > w - 4) || box.y < 24 || (h && box.y + box.height > h - 40))
            continue;
          if (taken.some((b) => overlaps(box, b))) continue;
          if (
            clear &&
            others.some(
              (d) => d.x + 5 > box.x && d.x - 5 < box.x + box.width && d.y + 5 > box.y && d.y - 5 < box.y + box.height,
            )
          )
            continue;
          taken.push(box);
          placed?.(index, { x, y, align: right ? "left" : "right" });
          return { x, y, align: right ? "left" : "right", verticalAlign: "middle", hideOverlap: false };
        }
    // No nearby slot fits. Keep this label outside the clipped canvas, rather than letting the
    // renderer's mark-size heuristic hide a higher-priority label that already has a safe slot.
    placed?.(index, null);
    return { x: -10000, y: -10000, hideOverlap: true };
  };
}
