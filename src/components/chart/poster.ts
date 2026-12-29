import { attrSafe, escapeSvg } from "./export-frame";
import { markFillSvg } from "./theme-tokens";
import { markColor, type ChartPalette } from "./palette";

export type Layout = "auto" | "rows" | "stacked" | "columns";

export interface PosterRow {
  id: string;
  rank: number;
  name: string;
  effort?: string;
  value: string;
  share: number;
  labId: string;
  labColor?: string;
  /** Figures beside the value, one per `PosterOptions.heads`: cost and time per task. */ extra?: string[];
}
export type Logos = Record<string, { uri: string; flip: boolean }>;
export type Measure = (text: string, size: number, family: string, weight?: number) => number;

export const SERIF = "Newsreader, Georgia, serif";
export const fontsOf = (pal: ChartPalette) => ({
  sans: plain(pal.fonts?.sans) ?? "Inter, Arial, sans-serif",
  mono: plain(pal.fonts?.mono) ?? "JetBrains Mono, Menlo, monospace",
});
/** An exported picture cannot read the page's CSS variables. */
const plain = (f?: string) => f?.replace(/var\(--font-[a-z0-9-]+\),?\s*/g, "").trim() || undefined;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const f = (n: number) => Math.round(n * 10) / 10;

/** Words onto at most `max` lines of `width`; the type shrinks until they fit. */
export function wrapTitle(
  title: string,
  width: number,
  size: number,
  measure: Measure,
  max = 3,
): { lines: string[]; size: number } {
  for (let s = size; ; s -= 1) {
    const lines: string[] = [""];
    for (const word of title.split(/\s+/).filter(Boolean)) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (lines.at(-1) && measure(next, s, SERIF) > width) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    if ((lines.length <= max && lines.every((l) => measure(l, s, SERIF) <= width)) || s <= 14)
      return { lines: lines.length === 2 ? balance(lines.join(" "), s, measure) : lines.slice(0, max), size: s };
  }
}

/** Two lines as even as the words allow, so one short word is never left alone. */
function balance(title: string, size: number, measure: Measure): string[] {
  const words = title.split(" ");
  let best = [title],
    long = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")],
      w = Math.max(...lines.map((l) => measure(l, size, SERIF)));
    if (w < long) {
      long = w;
      best = lines;
    }
  }
  return best;
}

/** The title band and footer every picture shares, in design pixels. */
export function frameOf(W: number, H: number, title: string, text: number, measure: Measure) {
  const u = Math.sqrt(W * H) / 720,
    pad = Math.round(38 * u);
  const t = wrapTitle(title, W - pad * 2, 34 * u * text, measure),
    line = t.size * 1.14;
  const foot = 13 * u * clamp(text, 0.9, 1.3);
  return {
    u,
    pad,
    title: { ...t, line, first: pad + t.size * 0.78 },
    top: pad + line * t.lines.length + 18 * u,
    foot: { size: foot, y: H - pad * 0.62 },
    bottom: H - pad * 0.62 - foot - 14 * u,
  };
}
export function titleSvg(fr: ReturnType<typeof frameOf>, pal: ChartPalette) {
  return `<g data-part="title">${fr.title.lines.map((l, i) => `<text x="${f(fr.pad)}" y="${f(fr.title.first + i * fr.title.line)}" font-family="${SERIF}" font-size="${f(fr.title.size)}" fill="${pal.ink}">${escapeSvg(l)}</text>`).join("")}</g>`;
}
export const footSvg = (fr: ReturnType<typeof frameOf>, mono: string, pal: ChartPalette) =>
  `<text data-part="foot" x="${fr.pad}" y="${f(fr.foot.y)}" font-family="${mono}" font-size="${f(fr.foot.size)}" fill="${pal.grey}">mypriors.com</text>`;

/**
 * What the picture draws for a shape: how the models are arranged, and in how many columns. Tall shapes put each name above its
 * bar while there is room; two columns are used when one would crush the rows, and put names above bars too once a column is
 * too narrow for a name and a bar side by side.
 */
export function arrange(
  layout: Layout,
  W: number,
  H: number,
  bodyH: number,
  n: number,
  text: number,
): { mode: "rows" | "stacked" | "columns"; cols: 1 | 2 } {
  if (layout === "columns") return { mode: layout, cols: 1 };
  const u = Math.sqrt(W * H) / 720,
    ar = W / H,
    tall = ar < 0.95,
    per = (cols: number) => bodyH / Math.ceil(n / cols);
  const column = (W - 106 * u) / 2,
    crowded = per(1) < 29 * u * text || (ar >= 1.25 && n > 12) || (!tall && n > 12);
  const cols = !tall && n > 5 && crowded && column >= 270 * u ? 2 : 1;
  const stacked =
    layout === "stacked" ||
    (layout === "auto" && (cols === 2 ? column < 400 * u && per(2) >= 38 * u * text : tall && per(1) >= 44 * u * text));
  return { mode: stacked ? "stacked" : "rows", cols };
}

export interface PosterOptions {
  W: number;
  H: number;
  title: string;
  /** While the title is being typed over the picture. */ hideTitle?: boolean;
  text: number;
  layout: Layout;
  logos?: Logos;
  spot: string[];
  /** Names over the rows' extra figures; none draws only the value. */ heads?: string[];
  /** Where the extra figures come from, over the footer. */ note?: string;
  pal: ChartPalette;
  measure: Measure;
}

/** Words onto lines of `width`. */
function wrapNote(text: string, width: number, size: number, family: string, measure: Measure): string[] {
  return text.split(" ").reduce<string[]>((lines, w) => {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${w}`, size, family) <= width) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
    return lines;
  }, []);
}

/**
 * The leaderboard as a picture of exactly `W` by `H`. The same models stay in it whatever the shape: rows, two columns,
 * names above their bars or upright columns are picked to fill the space, and the type grows with the room each model gets.
 */
export function posterSvg(rows: PosterRow[], o: PosterOptions): string {
  const { W, H, measure, text } = o,
    pal = attrSafe(o.pal),
    fr = frameOf(W, H, o.title, text, measure),
    { sans, mono } = fontsOf(pal),
    u = fr.u;
  const heads = o.heads ?? [],
    noteSize = fr.foot.size * 0.92,
    noteLines = o.note ? wrapNote(o.note, W - fr.pad * 2, noteSize, mono, measure) : [],
    noteH = noteLines.length ? noteLines.length * noteSize * 1.4 + 6 * u : 0;
  const bottom = fr.bottom - noteH;
  const track = pal.dark ? "#262624" : "#ECEAE3",
    n = Math.max(1, rows.length),
    bodyH = bottom - fr.top,
    { mode, cols } = arrange(o.layout, W, H, bodyH, n, text);
  const spot = new Set(o.spot.filter((id) => rows.some((r) => r.id === id)));
  const defs: string[] = [],
    fills = new Map<string, string>(),
    used = new Set<string>();
  const fill = (r: PosterRow) => {
    let v = fills.get(r.labId);
    if (!v) {
      const c = attrSafe(markColor(r.labColor, pal, r.labId) ?? "#A3A39B"),
        id = `pf-${W}-${H}-${r.labId.replace(/[^a-z0-9-]/gi, "")}`,
        grad = markFillSvg(id, c, pal);
      if (grad) defs.push(grad);
      v = grad ? `url(#${id})` : c;
      fills.set(r.labId, v);
    }
    return v;
  };
  const logo = (r: PosterRow, x: number, cy: number, s: number) => {
    const l = o.logos?.[r.labId];
    if (!l) {
      const c = attrSafe(markColor(r.labColor, pal, r.labId) ?? "#A3A39B");
      return o.logos ? `<circle cx="${f(x + s / 2)}" cy="${f(cy)}" r="${f(s * 0.24)}" fill="${c}"/>` : "";
    }
    const flip = l.flip && pal.dark;
    if (flip) used.add("flip");
    return `<image x="${f(x)}" y="${f(cy - s / 2)}" width="${f(s)}" height="${f(s)}" preserveAspectRatio="xMidYMid meet" href="${l.uri}"${flip ? ` filter="url(#pf-flip)"` : ""}/>`;
  };
  const group = (r: PosterRow, body: string, box: [number, number, number, number]) =>
    `<g data-row="${escapeSvg(r.id)}"${spot.size && !spot.has(r.id) ? ` opacity="0.4"` : ""}><rect x="${f(box[0])}" y="${f(box[1])}" width="${f(box[2])}" height="${f(box[3])}" fill="transparent"/>${body}</g>`;
  const weight = (r: PosterRow) => (spot.has(r.id) ? 700 : 500);
  const fit = (s: string, px: number, size: number, family: string) => {
    if (measure(s, size, family, 500) <= px) return s;
    let t = s;
    while (t.length > 2 && measure(`${t}…`, size, family, 500) > px) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };

  let body = "";
  if (mode === "columns") {
    const x0 = fr.pad,
      width = W - fr.pad * 2,
      slot = width / n,
      bw = Math.min(slot * 0.68, 78 * u);
    const flat = clamp(slot * 0.19, 9, 17 * u) * Math.min(text, 1.25),
      words = rows.map((r) => r.name.split(" "));
    const split = (w: string[]) => {
      if (w.length < 2) return [w.join(" ")];
      let best = [w.join(" ")],
        long = Infinity;
      for (let i = 1; i < w.length; i++) {
        const a = w.slice(0, i).join(" "),
          b = w.slice(i).join(" "),
          m = Math.max(measure(a, flat, sans, 500), measure(b, flat, sans, 500));
        if (m < long) {
          long = m;
          best = [a, b];
        }
      }
      return best;
    };
    const wrapped = words.map(split),
      level = wrapped.every((ls) => ls.every((l) => measure(l, flat, sans, 500) <= slot - 3));
    // Slanted names have more room than level ones.
    const nameSize = level ? flat : clamp(slot * 0.31, 10, 15 * u) * Math.min(text, 1.25);
    // Efforts, when the leaderboard ranks them: on a line of their own under level names, after a slanted one.
    const effSize = nameSize * 0.82,
      effH = level && rows.some((r) => r.effort) ? effSize * 1.45 : 0,
      effortW = (r: PosterRow) => (!level && r.effort ? measure(r.effort, effSize, mono) + nameSize * 0.4 : 0);
    const longest = Math.max(...rows.map((r) => measure(r.name, nameSize, sans, 500) + effortW(r))),
      logoS = o.logos ? Math.min(slot * 0.52, 30 * u) : 0;
    // Cost and time stack under each name, at a size that keeps the longest of them inside its slot.
    const figures = heads.length
        ? Math.max(1, ...rows.flatMap((r) => heads.map((_, k) => measure(r.extra?.[k] ?? "–", 10, mono))))
        : 0,
      figSize = figures ? clamp(((slot - 3) / figures) * 10, 6, nameSize * 0.9) : 0,
      figH = heads.length * figSize * 1.35 + (heads.length ? 6 * u : 0);
    const under =
      (logoS ? logoS + 8 * u : 0) +
      (level ? nameSize * 2.35 + effH : Math.min(longest * 0.72 + nameSize, bodyH * 0.34)) +
      8 * u +
      figH;
    const base = bottom - under,
      valueSize = clamp(Math.min(slot / 3.1, 19 * u * text), 8, 30),
      tall = base - fr.top - valueSize - 8 * u;
    body = rows
      .map((r, i) => {
        const cx = x0 + slot * i + slot / 2,
          h = Math.max(2, r.share * tall),
          ny = base + 8 * u + (logoS ? logoS + 8 * u : 0);
        const name = level
          ? wrapped[i]
              .map(
                (l, j) =>
                  `<text x="${f(cx)}" y="${f(ny + nameSize * (0.85 + j * 1.15))}" text-anchor="middle" font-family="${sans}" font-size="${f(nameSize)}" font-weight="${weight(r)}" fill="${pal.ink}">${escapeSvg(l)}</text>`,
              )
              .join("") +
            (r.effort
              ? `<text x="${f(cx)}" y="${f(ny + nameSize * 2.35 + effSize * 0.85)}" text-anchor="middle" font-family="${mono}" font-size="${f(effSize)}" fill="${pal.grey}">${escapeSvg(r.effort)}</text>`
              : "")
          : `<text transform="translate(${f(cx + nameSize * 0.35)} ${f(ny + nameSize * 0.6)}) rotate(-46)" text-anchor="end" font-family="${sans}" font-size="${f(nameSize)}" font-weight="${weight(r)}" fill="${pal.ink}">${escapeSvg(fit(r.name, (under - figH - (logoS ? logoS + 16 * u : 8 * u)) * 1.35 - effortW(r), nameSize, sans))}${r.effort ? `<tspan dx="${f(nameSize * 0.4)}" font-family="${mono}" font-size="${f(effSize)}" font-weight="400" fill="${pal.grey}">${escapeSvg(r.effort)}</tspan>` : ""}</text>`;
        return group(
          r,
          `<rect x="${f(cx - bw / 2)}" y="${f(base - h)}" width="${f(bw)}" height="${f(h)}" rx="3" fill="${fill(r)}"/><text x="${f(cx)}" y="${f(base - h - 7 * u)}" text-anchor="middle" font-family="${mono}" font-size="${f(valueSize)}" font-weight="${weight(r)}" fill="${pal.ink}">${escapeSvg(r.value)}</text>${logoS ? logo(r, cx - logoS / 2, base + 8 * u + logoS / 2, logoS) : ""}${name}${heads.map((_, k) => `<text x="${f(cx)}" y="${f(bottom - figH + 6 * u + figSize * (0.9 + k * 1.35))}" text-anchor="middle" font-family="${mono}" font-size="${f(figSize)}" fill="${pal.grey}">${escapeSvg(r.extra?.[k] ?? "–")}</text>`).join("")}`,
          [cx - slot / 2, fr.top, slot, bottom - fr.top],
        );
      })
      .join("");
  } else {
    const per = Math.ceil(n / cols),
      gap = 30 * u,
      colW = (W - fr.pad * 2 - gap * (cols - 1)) / cols;
    const headSize = heads.length ? clamp(11.5 * u * text, 8, 18 * u) : 0,
      headH = headSize * 1.9,
      room = bodyH - headH;
    const pitch = Math.min(room / per, (mode === "stacked" ? 104 : 76) * u * Math.max(1, text)),
      y0 = fr.top + headH + (room - pitch * per) / 2;
    const widths = (size: number) => {
      const small = size * 0.74,
        effortW = (r: PosterRow) => (r.effort ? measure(r.effort, small, mono) + size * 0.4 : 0);
      const extraW = heads.map(
        (h, k) =>
          Math.max(measure(h, headSize, mono), ...rows.map((r) => measure(r.extra?.[k] ?? "–", small, mono))) +
          size * 0.8,
      );
      return {
        small,
        effortW,
        extraW,
        extras: extraW.reduce((a, b) => a + b, 0),
        rankW: measure(`${rows.at(-1)?.rank ?? n}`, small, mono) + size * 0.55,
        logoS: o.logos ? size * 1.15 : 0,
        logoGap: o.logos ? size * 0.4 : 0,
        valueW:
          Math.max(
            ...rows.map((r) => measure(r.value, size, mono, 600)),
            heads.length ? measure("Score", headSize, mono) : 0,
            0,
          ) + (heads.length ? size * 0.8 : 2),
        longest: Math.max(...rows.map((r) => measure(r.name, size, sans, 700) + effortW(r)), 0) + 2,
      };
    };
    // As large as the row allows, then smaller until every name is whole and, beside a bar, the bar keeps real length.
    let size =
      mode === "stacked"
        ? clamp(pitch * 0.33 * text, 9, Math.min(pitch * 0.5, 30 * u * text))
        : clamp(pitch * 0.47 * text, 8, Math.min(pitch * 0.74, 23 * u * text));
    for (; size > 10.5 * u; size -= 0.5) {
      const w = widths(size),
        used = w.rankW + w.logoS + w.logoGap + w.longest + w.valueW + w.extras;
      if (mode === "stacked" ? used + size * 0.8 <= colW : used + size * 1.4 <= colW * (heads.length ? 0.85 : 0.7))
        break;
    }
    const { small, effortW, extraW, extras, rankW, logoS, logoGap, valueW, longest } = widths(size),
      nameW = Math.min(longest, colW * 0.5);
    const extraAt = (right: number, k: number) => right - valueW - extraW.slice(k + 1).reduce((a, b) => a + b, 0);
    const headRow = heads.length
      ? Array.from({ length: cols }, (_, c) => {
          const right = fr.pad + c * (colW + gap) + colW;
          return [...heads.map((h, k) => [extraAt(right, k), h] as const), [right, "Score"] as const]
            .map(
              ([hx, h]) =>
                `<text x="${f(hx)}" y="${f(y0 - headSize * 0.6)}" text-anchor="end" font-family="${mono}" font-size="${f(headSize)}" fill="${pal.grey}">${escapeSvg(h)}</text>`,
            )
            .join("");
        }).join("")
      : "";
    body = rows
      .map((r, i) => {
        const x = fr.pad + Math.floor(i / per) * (colW + gap),
          y = y0 + (i % per) * pitch,
          mid = y + pitch / 2;
        const named = (nx: number, base: number, room: number) =>
          `<text x="${f(nx)}" y="${f(base)}" font-family="${sans}" font-size="${f(size)}" font-weight="${weight(r)}" fill="${pal.ink}">${escapeSvg(fit(r.name, room - effortW(r), size, sans))}${r.effort ? `<tspan dx="${f(size * 0.4)}" font-family="${mono}" font-size="${f(small)}" font-weight="400" fill="${pal.grey}">${escapeSvg(r.effort)}</tspan>` : ""}</text>`;
        const rank = (base: number) =>
          `<text x="${f(x + rankW - size * 0.55)}" y="${f(base)}" text-anchor="end" font-family="${mono}" font-size="${f(small)}" fill="${pal.grey}">${r.rank}</text>`;
        const value = (base: number) =>
          `<text x="${f(x + colW)}" y="${f(base)}" text-anchor="end" font-family="${mono}" font-size="${f(size)}" font-weight="${weight(r)}" fill="${pal.ink}">${escapeSvg(r.value)}</text>`;
        const figuresAt = (base: number) =>
          extraW
            .map(
              (_, k) =>
                `<text x="${f(extraAt(x + colW, k))}" y="${f(base)}" text-anchor="end" font-family="${mono}" font-size="${f(small)}" fill="${pal.grey}">${escapeSvg(r.extra?.[k] ?? "–")}</text>`,
            )
            .join("");
        const bar = (bx: number, by: number, bw: number, bh: number) =>
          `<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(bh)}" rx="${f(Math.min(3, bh / 4))}" fill="${track}"/><rect x="${f(bx)}" y="${f(by)}" width="${f(Math.max(2, r.share * bw))}" height="${f(bh)}" rx="${f(Math.min(3, bh / 4))}" fill="${fill(r)}"/>`;
        if (mode === "stacked") {
          const barH = clamp(pitch * 0.23, 4, 24 * u),
            space = Math.max(3, pitch * 0.09),
            block = size + space + barH,
            top = y + (pitch - block) / 2,
            base = top + size * 0.82,
            nx = x + rankW + logoS + logoGap;
          return group(
            r,
            rank(base) +
              (o.logos ? logo(r, x + rankW, top + size * 0.5, logoS) : "") +
              named(nx, base, x + colW - valueW - extras - size * 0.6 - nx) +
              figuresAt(base) +
              value(base) +
              bar(x + rankW, top + size + space, colW - rankW, barH),
            [x, y, colW, pitch],
          );
        }
        const barH = Math.min(pitch * 0.52, 28 * u),
          base = mid + size * 0.35,
          nx = x + rankW + logoS + logoGap,
          bx = nx + nameW + size * 0.7;
        return group(
          r,
          rank(base) +
            (o.logos ? logo(r, x + rankW, mid, logoS) : "") +
            named(nx, base, nameW) +
            bar(bx, mid - barH / 2, Math.max(16, x + colW - valueW - extras - size * 0.7 - bx), barH) +
            figuresAt(base) +
            value(base),
          [x, y, colW, pitch],
        );
      })
      .join("");
    body = headRow + body;
  }
  body += noteLines
    .map(
      (l, i) =>
        `<text x="${f(fr.pad)}" y="${f(bottom + 6 * u + noteSize * (0.9 + i * 1.4))}" font-family="${mono}" font-size="${f(noteSize)}" fill="${pal.grey}">${escapeSvg(l)}</text>`,
    )
    .join("");
  if (used.has("flip"))
    defs.push(
      `<filter id="pf-flip" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.333 -0.667 -0.667 0 1  -0.667 0.333 -0.667 0 1  -0.667 -0.667 0.333 0 1  0 0 0 1 0"/></filter>`,
    );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}<rect width="${W}" height="${H}" fill="${pal.bg}"/>${o.hideTitle ? "" : titleSvg(fr, pal)}${body}${footSvg(fr, mono, pal)}</svg>`;
}
