import { attrSafe, escapeSvg as esc } from "./export-frame";
import { formatValue, inOwnUnit, type RadarAxis } from "./radar-data";
import { radarLabels, textWidth, wrapText } from "./radar-labels";
import { radarSvg, type RadarSeries, type RadarSvgPalette } from "./radar-view";

/** The strengths chart drawn to fill the screenshot editor's room exactly: the radar, or one small bar list per benchmark. */

type Draw = Omit<Parameters<typeof radarSvg>[0], "size" | "legend" | "labelW">;
const SANS = "Inter, system-ui, sans-serif",
  MONO = "'JetBrains Mono', monospace";
const f = (n: number) => +n.toFixed(1);
const sheet = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
const sizeOf = (svg: string) => ({
  w: Number(svg.match(/^<svg[^>]*?\swidth="([\d.]+)/)?.[1] ?? 1),
  h: Number(svg.match(/^<svg[^>]*?\sheight="([\d.]+)/)?.[1] ?? 1),
});
const placed = (svg: string, x: number, y: number, w: number, h: number) => {
  const s = sizeOf(svg);
  return svg.replace(
    /^<svg([^>]*)>/,
    (_, a: string) =>
      `<svg x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" viewBox="0 0 ${s.w} ${s.h}" preserveAspectRatio="xMidYMid meet"${a.replace(/\s(xmlns|width|height|viewBox)="[^"]*"/g, "")}>`,
  );
};

const safeColors = (series: RadarSeries[]) => series.map((s) => ({ ...s, color: attrSafe(s.color) }));

/** Whether two benchmark names around a radar of radius `R` would touch. */
export function labelsTouch(names: string[], R: number, maxW: number): boolean {
  const boxes = radarLabels(names, { R, px: 12, maxW }).labels.map((l) => ({ x: l.left, y: l.y - 12, w: l.w, h: l.h }));
  return boxes.some((a, i) =>
    boxes.slice(i + 1).some((b) => a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3 && a.y < b.y + b.h && b.y < a.y + a.h),
  );
}

/**
 * The radar, as large as the room allows: the legend beside it in a wide room, under it in two columns in a tall one. Benchmark
 * names never touch: the circle starts where they clear each other, and a narrow room shrinks the whole drawing a little rather
 * than the circle a lot, wrapping names shorter when that helps.
 */
export function fitRadar(given: Draw, width: number, height: number): string {
  const draw: Draw = { ...given, pal: attrSafe(given.pal), series: safeColors(given.series) };
  const pal: RadarSvgPalette = draw.pal,
    beside = width / height >= 1.2,
    items = draw.series.length + (draw.ghost ? 1 : 0),
    rows = Math.ceil(items / 2);
  const under = beside ? 0 : Math.min(height * 0.34, rows * 34),
    room = height - under - (beside ? 0 : 12),
    names = draw.axes.map((a) => a.label);
  const drawn = (R: number, labelW: number) => {
    const svg = radarSvg({ ...draw, size: R * 2, legend: beside, labelW }),
      s = sizeOf(svg),
      k = Math.min(1.15, width / s.w, room / s.h);
    return { svg, s, k, R, labelW, score: R * k * Math.min(1, k) };
  };
  let best: ReturnType<typeof drawn> | null = null;
  for (const labelW of beside ? [132] : [132, 108, 88])
    for (let R = 70; R < 700; R *= 1.07) {
      if (labelsTouch(names, R, labelW)) continue;
      const next = drawn(R, labelW);
      if (!best || next.score > best.score) best = next;
      if (next.k < 0.5) break;
    }
  best ??= drawn(160, 132);
  const w = best.s.w * best.k,
    h = best.s.h * best.k,
    top = (height - h - (beside ? 0 : under + 12)) / 2;
  let out = placed(best.svg, (width - w) / 2, top, w, h);
  if (!beside) {
    const col = width / 2,
      line = under / rows,
      y0 = top + h + 12;
    const at = (i: number) => ({ x: (i % 2) * col + 4, y: y0 + Math.floor(i / 2) * line + line / 2 });
    draw.series.forEach((m, i) => {
      const { x, y } = at(i),
        score = draw.meta?.get(m.id)?.score.toFixed(1) ?? "",
        px = Math.min(14, (col - 44 - textWidth(score, 11)) / textWidth(m.name, 1));
      out += `<line x1="${f(x)}" y1="${f(y - 4)}" x2="${f(x + 20)}" y2="${f(y - 4)}" stroke="${m.color}" stroke-width="2.5" stroke-linecap="round"${m.dash ? ` stroke-dasharray="${m.dash}"` : ""}/><text x="${f(x + 28)}" y="${f(y)}" font-family="${SANS}" font-size="${f(px)}" fill="${pal.ink}">${esc(m.name)}${score ? `<tspan font-family="${MONO}" font-size="11" fill="${pal.grey}" dx="8">${score}</tspan>` : ""}</text>`;
    });
    if (draw.ghost) {
      const { x, y } = at(draw.series.length);
      out += `<rect x="${f(x + 1)}" y="${f(y - 9)}" width="18" height="10" rx="2" fill="${pal.ghost}" stroke="${pal.grey}" stroke-dasharray="2 2"/><text x="${f(x + 28)}" y="${f(y)}" font-family="${SANS}" font-size="13" fill="${pal.grey}">Field median</text>`;
    }
  }
  return sheet(width, height, out);
}

const NAME = 11,
  VALUE = 10.5,
  HEAD = 12.5,
  HEAD_LINE = 15,
  ROW = 15,
  GAPX = 20,
  GAPY = 12,
  BAR = 44;

/** One block per benchmark, every model's bar named and valued, in as many columns as give the largest text that fits. */
export function fitBars(
  axes: RadarAxis[],
  given: RadarSeries[],
  colors: Pick<RadarSvgPalette, "ink" | "grey">,
  width: number,
  height: number,
): string {
  const series = safeColors(given),
    pal = attrSafe({ ink: colors.ink, grey: colors.grey });
  const blocks = axes.map((axis, i) => ({
    axis,
    bars: series
      .flatMap((s) => {
        const p = s.points[i];
        return p?.value == null || !inOwnUnit(p, axis)
          ? []
          : [{ s, p, size: Math.max(0, p.raw ?? p.value), text: formatValue(p, axis).replace(/\.0%$/, "%") }];
      })
      .sort((a, b) => b.p.value! - a.p.value! || a.s.name.localeCompare(b.s.name)),
  }));
  const nameW = Math.max(0, ...series.map((s) => textWidth(s.name, NAME))) + 8,
    valueW = Math.max(0, ...blocks.flatMap((b) => b.bars.map((x) => textWidth(x.text, VALUE) * 1.08))) + 6;
  const lay = (k: number, cols: number) => {
    const w = width / k,
      col = (w - GAPX * (cols - 1)) / cols;
    if (col < nameW + valueW + BAR) return null;
    const cells = blocks.map((b) => {
      const head = wrapText(b.axis.name, HEAD, col * 0.96);
      return { ...b, head, h: head.length * HEAD_LINE + Math.max(1, b.bars.length) * ROW + 4 };
    });
    const lines = Array.from({ length: Math.ceil(cells.length / cols) }, (_, r) =>
      cells.slice(r * cols, (r + 1) * cols),
    );
    const tall = lines.reduce((a, l) => a + Math.max(...l.map((c) => c.h)), 0) + GAPY * (lines.length - 1);
    return { k, col, lines, tall, fits: tall <= height / k };
  };
  let best: ReturnType<typeof lay> = null;
  for (let k = 1.7; k >= 0.4 && !best?.fits; k -= 0.05)
    for (const cols of [1, 2, 3, 4]) {
      const l = lay(k, cols);
      if (l && (l.fits ? !best?.fits || l.tall > best.tall : !best)) best = l;
    }
  if (!best) return sheet(width, height, "");
  // Past every size that fits (a long list in a flat shape), the whole sheet shrinks into the room.
  const k = Math.min(best.k, height / best.tall),
    spare = Math.max(0, height / k - best.tall),
    gapY = GAPY + Math.min(18, spare / Math.max(1, best.lines.length - 1));
  let y = Math.max(0, (height / k - best.tall - (gapY - GAPY) * (best.lines.length - 1)) / 2),
    out = "";
  const left = Math.max(0, (width / k - (best.col * best.lines[0].length + GAPX * (best.lines[0].length - 1))) / 2);
  for (const line of best.lines) {
    line.forEach((c, i) => {
      const x = left + i * (best.col + GAPX),
        room = best.col - nameW - valueW,
        max = Math.max(...c.bars.map((b) => b.size), 1e-9);
      out += c.head
        .map(
          (t, n) =>
            `<text x="${f(x)}" y="${f(y + HEAD + n * HEAD_LINE)}" font-family="${SANS}" font-size="${HEAD}" font-weight="600" fill="${pal.ink}">${esc(t)}</text>`,
        )
        .join("");
      const top = y + c.head.length * HEAD_LINE + 4;
      if (!c.bars.length)
        out += `<text x="${f(x)}" y="${f(top + 11)}" font-family="${SANS}" font-size="${NAME}" fill="${pal.grey}">No scores here</text>`;
      c.bars.forEach((b, n) => {
        const by = top + n * ROW,
          bw = Math.max(2, (b.size / max) * room);
        out += `<text x="${f(x + nameW - 8)}" y="${f(by + 11)}" text-anchor="end" font-family="${SANS}" font-size="${NAME}" fill="${pal.grey}">${esc(b.s.name)}</text><rect x="${f(x + nameW)}" y="${f(by + 3)}" width="${f(bw)}" height="9" rx="2" fill="${b.s.color}"${b.p.estimated ? ' opacity="0.6"' : ""}/><text x="${f(x + nameW + bw + 5)}" y="${f(by + 11)}" font-family="${MONO}" font-size="${VALUE}" fill="${pal.ink}">${esc(b.text)}</text>`;
      });
    });
    y += Math.max(...line.map((c) => c.h)) + gapY;
  }
  return sheet(width, height, `<g transform="scale(${+k.toFixed(3)})">${out}</g>`);
}
