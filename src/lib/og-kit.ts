import { labLogo } from "@/data/lab-logos";
import { markColor, LIGHT_PALETTE } from "@/components/chart/theme-tokens";
import { escapeSvg } from "@/components/chart/export-frame";
import { textWidth, wrapText } from "@/components/chart/radar-labels";
import { readRuntimeFile } from "./runtime-files";
import { rasterize } from "@/lib/rasterize";

/**
 * Parts every page's share card is drawn from (1200×630, as SVG, rasterized by resvg): the site's light tokens, lab logos as they
 * appear on the page, the wordmark, and the upright ranking columns of the data page. X prints a card's title over its bottom-left
 * corner, so nothing a reader needs sits there: the address and the wordmark go bottom right.
 */
export const W = 1200,
  H = 630,
  X0 = 64,
  X1 = W - 64;
export const K = {
  bg: "#FBFBF9",
  ink: "#1A1A1A",
  ink2: "#4A4A45",
  grey: "#7B7B73",
  hair: "#DDDBD4",
  pale: "#ECEAE3",
  accent: "#2F4FB0",
  white: "#FFFFFF",
} as const;
export const e = escapeSvg;
export { textWidth, wrapText };
export const clip = (s: string, px: number, max: number) => {
  if (textWidth(s, px) <= max) return s;
  let t = s;
  while (t.length > 1 && textWidth(`${t}…`, px) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
};
export const labHex = (labId: string, color?: string) => markColor(color, LIGHT_PALETTE, labId);
export const shortDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const logoData = new Map<string, Promise<string | null>>();
/** A logo file as a data URI, read once per instance. Vercel traces `public/logos` into the card routes; Workers serves it from its assets. */
function logoUri(file: string): Promise<string | null> {
  let p = logoData.get(file);
  if (!p) {
    p = readRuntimeFile(`public/logos/${file}`)
      .then((b) => `data:${file.endsWith(".svg") ? "image/svg+xml" : "image/png"};base64,${b.toString("base64")}`)
      .catch(() => null);
    logoData.set(file, p);
  }
  return p;
}

/** A lab's logo at (x, y), size×size, or its initial on the lab color where it has no file (as `LabLogo` draws it). */
export async function logo(
  labId: string,
  x: number,
  y: number,
  size: number,
  name = labId,
  color?: string,
): Promise<string> {
  const entry = labLogo(labId),
    uri = entry?.file ? await logoUri(entry.file) : null;
  if (uri)
    return `<image href="${uri}" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`;
  const fill = labId !== "other" && color && color.toUpperCase() !== "#A3A39B" ? labHex(labId, color) : null;
  const initial = labId === "other" ? "?" : (entry?.name ?? name).slice(0, 1).toUpperCase();
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.22}" fill="${fill ?? K.white}" stroke="${fill ? "none" : K.hair}"/><text x="${x + size / 2}" y="${y + size * 0.7}" text-anchor="middle" font-family="Inter" font-weight="600" font-size="${Math.round(size * 0.55)}" fill="${fill ? K.white : K.ink2}">${e(initial)}</text>`;
}

/** The wordmark, its i in indigo. `anchor` is where (x, y) sits on the baseline. */
export const wordmark = (x: number, y: number, size = 36, anchor: "start" | "end" = "end") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Newsreader" font-size="${size}" fill="${K.ink}">pr<tspan fill="${K.accent}">i</tspan>ors</text>`;

/** Bottom right: the page's address, then the wordmark. */
export const footer = (pathText: string) =>
  `<text x="${X1 - 132}" y="${H - 40}" text-anchor="end" font-family="JetBrains Mono" font-size="16" fill="${K.grey}">${e(`mypriors.com${pathText}`)}</text>${wordmark(X1, H - 38, 36)}`;

/** A page title (Newsreader) with an optional line under it. Returns the SVG and the y below it. */
export function heading(
  title: string,
  sub?: string,
  { size = 58, y = 108, maxW = X1 - X0 }: { size?: number; y?: number; maxW?: number } = {},
) {
  let out = `<text x="${X0}" y="${y}" font-family="Newsreader" font-size="${size}" fill="${K.ink}">${e(clip(title, size * 0.86, maxW))}</text>`;
  let below = y + 18;
  if (sub) {
    out += `<text x="${X0}" y="${y + 46}" font-family="Inter" font-size="22" fill="${K.ink2}">${e(clip(sub, 22, maxW))}</text>`;
    below = y + 64;
  }
  return { svg: out, below };
}

export interface Column {
  id: string;
  name: string;
  labId: string;
  color?: string;
  value: number;
  label?: string;
  sub?: string;
}

/**
 * The data page's ranking as upright columns: value on top, the lab color as the column, then under the baseline the rank, the logo
 * and the name (two lines at most, never cut mid-word). Heights start at zero, as on the page: scores are drawn as published.
 */
export async function columns(
  rows: Column[],
  box: { x: number; y: number; w: number; h: number },
  opts: {
    rank?: boolean;
    ranks?: number[];
    max?: number;
    logo?: number;
    name?: number;
    subs?: boolean;
    lines?: number;
  } = {},
): Promise<string> {
  const n = rows.length;
  if (!n) return "";
  const pitch = box.w / n,
    bar = Math.min(76, pitch * 0.62),
    logoSize = opts.logo ?? Math.min(30, pitch * 0.34),
    px = opts.name ?? (pitch > 104 ? 18 : pitch > 90 ? 16.5 : 15);
  const lineCap = opts.lines ?? 2,
    under = (opts.rank === false ? 0 : 22) + logoSize + 14 + px * 1.2 * lineCap + (opts.subs ? 20 : 0);
  const base = box.y + box.h - under,
    top = box.y + 30,
    max = opts.max ?? (Math.max(...rows.map((r) => r.value)) || 1);
  const out: string[] = [
    `<line x1="${box.x}" y1="${base}" x2="${box.x + box.w}" y2="${base}" stroke="${K.ink}" stroke-width="1.2"/>`,
  ];
  for (const [i, r] of rows.entries()) {
    const cx = box.x + pitch * (i + 0.5),
      hgt = Math.max(3, (r.value / max) * (base - top)),
      fill = labHex(r.labId, r.color);
    out.push(
      `<rect x="${(cx - bar / 2).toFixed(1)}" y="${(base - hgt).toFixed(1)}" width="${bar.toFixed(1)}" height="${hgt.toFixed(1)}" fill="${fill}"/>`,
    );
    out.push(
      `<text x="${cx.toFixed(1)}" y="${(base - hgt - 10).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono" font-weight="500" font-size="${pitch > 90 ? 19 : 17}" fill="${K.ink}">${e(r.label ?? r.value.toFixed(1))}</text>`,
    );
    let y = base + 22;
    if (opts.rank !== false) {
      out.push(
        `<text x="${cx.toFixed(1)}" y="${y}" text-anchor="middle" font-family="JetBrains Mono" font-size="13" fill="${K.grey}">${opts.ranks?.[i] ?? i + 1}</text>`,
      );
      y += 10;
    }
    out.push(await logo(r.labId, cx - logoSize / 2, y, logoSize, r.name, r.color));
    y += logoSize + 10 + px;
    const lines = wrapText(r.name, px, pitch - 8).slice(0, lineCap);
    for (const l of lines) {
      out.push(
        `<text x="${cx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-family="Inter" font-size="${px}" fill="${K.ink}">${e(clip(l, px, pitch - 6))}</text>`,
      );
      y += px * 1.2;
    }
    if (opts.subs && r.sub)
      out.push(
        `<text x="${cx.toFixed(1)}" y="${(y + 2).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono" font-size="13" fill="${K.grey}">${e(clip(r.sub, 13, pitch - 6))}</text>`,
      );
  }
  return out.join("");
}

/** A horizontal bar row list: rank, logo, name (and a grey second part), a plain bar, the value. */
export async function barRows(
  rows: (Column & { note?: string })[],
  box: { x: number; y: number; w: number; row: number },
  opts: { max?: number; nameW?: number; logo?: number; px?: number; valueW?: number } = {},
): Promise<string> {
  const out: string[] = [],
    px = opts.px ?? 22,
    lg = opts.logo ?? 26,
    nameW = opts.nameW ?? 360,
    valueW = opts.valueW ?? 86,
    max = opts.max ?? (Math.max(...rows.map((r) => r.value)) || 1);
  const barX = box.x + 40 + lg + 14 + nameW,
    barW = box.w - (barX - box.x) - valueW;
  for (const [i, r] of rows.entries()) {
    const y = box.y + i * box.row,
      mid = y + box.row / 2;
    out.push(
      `<text x="${box.x}" y="${mid + 5}" font-family="JetBrains Mono" font-size="15" fill="${K.grey}">${i + 1}</text>`,
    );
    out.push(await logo(r.labId, box.x + 40, mid - lg / 2, lg, r.name, r.color));
    const nx = box.x + 40 + lg + 14,
      name = clip(r.name, px, nameW - (r.note ? Math.min(150, textWidth(r.note, 15) + 12) : 0) - 8);
    out.push(
      `<text x="${nx}" y="${mid + px * 0.36}" font-family="Inter" font-size="${px}" fill="${K.ink}">${e(name)}${r.note ? `<tspan dx="10" font-family="JetBrains Mono" font-size="15" fill="${K.grey}">${e(clip(r.note, 15, 150))}</tspan>` : ""}</text>`,
    );
    out.push(
      `<rect x="${barX}" y="${mid - 7}" width="${barW}" height="14" fill="${K.pale}"/><rect x="${barX}" y="${mid - 7}" width="${Math.max(3, (r.value / max) * barW).toFixed(1)}" height="14" fill="${labHex(r.labId, r.color)}"/>`,
    );
    out.push(
      `<text x="${box.x + box.w}" y="${mid + 7}" text-anchor="end" font-family="JetBrains Mono" font-weight="500" font-size="21" fill="${K.ink}">${e(r.label ?? r.value.toFixed(1))}</text>`,
    );
  }
  return out.join("");
}

/** The whole card: background, body, footer, rasterized at 2×. */
export function card(body: string, pathText: string, opts: { footer?: boolean } = {}): Promise<Buffer> {
  return rasterize(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${K.bg}"/>${body}${opts.footer === false ? "" : footer(pathText)}</svg>`,
    K.bg,
  );
}

export const PNG_HEADERS = {
  "content-type": "image/png",
  "cache-control": "public, max-age=600, s-maxage=21600, stale-while-revalidate=86400",
} as const;
