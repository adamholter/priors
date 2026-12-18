type Pixel = { x: number; y: number };
type Box = Pixel & { width: number; height: number };
type Position = Pixel & { align: "left" | "right"; nearby?: boolean };
/** The series draws in priority order, but the projection uses the input order. */
type Anchor = { dot: number; group?: string; score: number; rank: number; radius: number };

/** Place selected labels in priority order, trying both sides before hiding a crowded label.
 * Labels keep clear of each other and, where a slot allows, of the other marks (`dots`: the marks' pixel
 * positions, when the chart can supply them). `fontPx` is each label's font size: ECharts hands over the label box at the
 * size it had before a size change, so the box is scaled up to the configured size. `placed` hears where each label landed (null when hidden), so a leader line can join it to its dot. Self-contained so standalone HTML exports can use the same function. */
export function scatterLabelLayout(width: () => number | undefined, height: () => number | undefined, visible: boolean[], dots?: () => ({ x: number; y: number }[] | undefined), fontPx?: number[], placed?: (index: number, at: Position | null) => void,
  /** Names placed by hand in the screenshot editor: where each goes, from its dot, and the room they all take. */
  pins?: { at: (index: number) => { dx: number; dy: number } | undefined; reserved: () => { x: number; y: number; width: number; height: number }[] },
  /** Reuse the original plot's automatic positions only while the screenshot matches it. */
  original?: (index: number) => Position | undefined,
  /** Only automatic model names may change effort. Tags and user placements keep their own dot. */
  automatic?: { anchors: Anchor[]; font: string },
  /** The plot's left edge: a name never runs into the y axis's numbers to its left ("GPT-6.1 Terra" over "30" on a phone, 2026-12-18). */
  minX = 4) {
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
  if (anchors) for (const list of efforts.values()) list.sort((a, b) => anchors[b].score - anchors[a].score || anchors[b].rank - anchors[a].rank);
  // Test both the nearest edge of the text and its center.
  const distance = (d: Pixel, b: Box, center: boolean) => {
    const dx = Math.abs(d.x - b.x - b.width / 2), dy = Math.abs(d.y - b.y - b.height / 2);
    return center ? Math.hypot(dx, dy) : Math.hypot(Math.max(0, dx - b.width / 2), Math.max(0, dy - b.height / 2));
  };
  const overlaps = (a: Box, b: Box) => a.x < b.x + b.width + 3 && a.x + a.width + 3 > b.x && a.y < b.y + b.height + 3 && a.y + a.height + 3 > b.y;
  let pixels: Pixel[] | undefined;
  const assigned: { dot: Pixel; name: Box }[] = [];
  const plans = new Map<string, { owner: number; at: Position } | null>();
  let visited = new Set<number>();
  let occupied: Box[] | null = null;
  return (p: { dataIndex?: number; text?: string; rect: { x: number; y: number; width: number; height: number }; labelRect: { x: number; y: number; width: number; height: number } }): { hideOverlap: boolean; x?: number; y?: number; align?: "left" | "right" | "center"; verticalAlign?: "middle" } => {
    const index = p.dataIndex ?? -1;
    // ECharts may reuse marks in their old traversal order after data changes.
    // A repeated index starts a new pass; a smaller, unseen index does not.
    if (visited.has(index)) { occupied = null; pixels = undefined; assigned.length = 0; plans.clear(); visited = new Set(); }
    visited.add(index);
    const taken = occupied ??= pins?.reserved() ?? [];
    const pin = pins?.at(index);
    if (pin) {
      const x = p.rect.x + p.rect.width / 2 + pin.dx, y = p.rect.y + p.rect.height / 2 + pin.dy;
      const half = p.labelRect.width / 2, tall = Math.max(p.labelRect.height, fontPx?.[index] ?? 0) / 2;
      // The leader runs to the side of the name that faces its dot.
      placed?.(index, Math.abs(pin.dx) > half ? { x: pin.dx > 0 ? x - half : x + half, y, align: pin.dx > 0 ? "left" : "right" } : { x: x + 3, y: pin.dy > 0 ? y - tall : y + tall, align: "left" });
      return { x, y, align: "center", verticalAlign: "middle", hideOverlap: false };
    }
    const w = width(), h = height(), r = p.labelRect;
    const fallback: { hideOverlap: boolean; x?: number; align?: "right" } = { hideOverlap: true };
    if (w && r.x + r.width > w - 4) { fallback.x = p.rect.x - 7; fallback.align = "right"; }
    if (!visible[index]) { placed?.(index, null); return fallback; }
    if (original) {
      const at = original(index);
      placed?.(index, at ?? null);
      return at ? { ...at, verticalAlign: "middle", hideOverlap: false } : { x: -10000, y: -10000, hideOverlap: true };
    }
    // The label box can be stale: after the label size is raised ECharts still reports the old, smaller box (a 150% label
    // came through at 100%). Scale it up to the configured font size, which is known. The canvas also measures text with a
    // fallback font that is a few percent narrower than the web font, so the reserve is a little wider than the text.
    const want = (fontPx?.[index] ?? 0) * 1.13, grow = want > r.height ? want / r.height : 1;
    // Above about twice the default size the stale box underestimates more, so the reserve widens with it.
    const tw = r.width * grow * (grow > 1.6 ? 1.16 : 1.08), th = Math.max(r.height, want);
    pixels ??= dots?.();
    const group = anchors?.[index]?.group;
    if (anchors && group) {
      const result = () => {
        const plan = plans.get(group);
        const at = plan?.owner === index ? plan.at : null;
        placed?.(index, at);
        return at ? { x: at.x, y: at.y, align: at.align, verticalAlign: "middle" as const, hideOverlap: false }
          : { x: -10000, y: -10000, hideOverlap: true };
      };
      if (plans.has(group) || !pixels || pixels.length < anchors.length) return result();
      const all = pixels, size = fontPx?.[index];
      let text = r.width * grow;
      if (family && size && p.text && typeof document !== "undefined") {
        ctx ??= document.createElement("canvas").getContext("2d");
        if (ctx) {
          ctx.font = size + "px " + family;
          text = ctx.measureText(p.text).width || text;
        }
      }
      const padding = Math.max(3, text * 0.04);
      // After the visible marks come offscreen points and samples of the frontier.
      // They obstruct text, but cannot own a name or compete for it.
      const obstacles = all.slice(anchors.length);
      for (const owner of efforts.get(group)!) {
        const a = anchors[owner], d = all[a.dot], gap = a.radius + 6, diag = gap * 0.72;
        if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) continue;
        const up = -gap - th / 2, down = -up, corner = diag + th / 2;
        for (const [dx, dy] of [
          [gap, 0], [-gap - text, 0], [-text / 2, up], [-text / 2, down],
          [diag, -corner], [-diag - text, -corner], [diag, corner], [-diag - text, corner],
          [-text / 4, up], [-text * 0.75, up], [-text / 4, down], [-text * 0.75, down],
        ]) {
          const name = { x: d.x + dx, y: d.y + dy - th / 2, width: text, height: th };
          const box = { x: name.x - padding, y: name.y - 3, width: text + 2 * padding, height: th + 6 };
          if (box.x < minX || (w && box.x + box.width > w - 4) || box.y < 24 || (h && box.y + box.height > h - 40)) continue;
          if (taken.some(b => overlaps(box, b))) continue;
          if (obstacles.some(q => q.x > box.x && q.x < box.x + box.width && q.y > box.y && q.y < box.y + box.height)) continue;
          const ambiguous = [false, true].some(center => {
            const limit = distance(d, name, center) + 4;
            if (anchors.some(b => b.dot !== a.dot && distance(all[b.dot], name, center) <= limit)) return true;
            return assigned.some(prev => distance(d, prev.name, center) <= limit ||
              distance(prev.dot, name, center) <= distance(prev.dot, prev.name, center) + 4);
          });
          if (ambiguous) continue;
          const left = dx + text <= 0;
          const at: Position = { x: name.x + (left ? text : 0), y: d.y + dy, align: left ? "right" : "left" };
          taken.push(box);
          assigned.push({ dot: d, name });
          plans.set(group, { owner, at: { ...at, nearby: true } });
          return result();
        }
      }
      // Leave the marks and hover targets intact if no effort can own this name clearly.
      plans.set(group, null);
      return result();
    }
    const reserve = tw + 12, tall = th + 8;
    const own = { x: p.rect.x + p.rect.width / 2, y: p.rect.y + p.rect.height / 2 };
    // Other marks, not this one (it sits within a few pixels of its own center).
    const others = (pixels ?? []).filter((d) => Number.isFinite(d.x) && Number.isFinite(d.y) && Math.hypot(d.x - own.x, d.y - own.y) > 4);
    const step = Math.max(12, tall / 2);
    const maxSteps = h ? Math.ceil(h / step) : 20;
    const offsets = Array.from({ length: maxSteps * 2 + 1 }, (_, i) => i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? -1 : 1) * step);
    for (const clear of [true, false]) for (const dy of offsets) for (const right of [true, false]) {
      const x = right ? p.rect.x + p.rect.width + 7 : p.rect.x - 7;
      const y = p.rect.y + p.rect.height / 2 + dy;
      const box = { x: right ? x - 6 : x - tw - 6, y: y - tall / 2, width: reserve, height: tall };
      if (box.x < minX || (w && box.x + box.width > w - 4) || box.y < 24 || (h && box.y + box.height > h - 40)) continue;
      if (taken.some(b => overlaps(box, b))) continue;
      if (clear && others.some((d) => d.x + 5 > box.x && d.x - 5 < box.x + box.width && d.y + 5 > box.y && d.y - 5 < box.y + box.height)) continue;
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
