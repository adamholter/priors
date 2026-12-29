import { escapeSvg } from "./export-frame";

/** One leaderboard row as the image draws it: `share` is the bar's length, 0 to 1. `effort` prints small after the name. */
export interface RankingImageRow {
  rank: number;
  label: string;
  effort?: string;
  value: string;
  share: number;
  fill: string;
  /** Figures between the bar and the value, one per `heads`: cost and time per task. */ extra?: string[];
}

/** A row's height at a label size (1 is the page's own). */
export const rankingRowPitch = (scale = 1) => Math.round(30 * scale);
/** How many rows an image this tall holds. Never none. */
export const rankingRowsFit = (height: number, scale = 1) =>
  Math.max(1, Math.floor((height + 4) / rankingRowPitch(scale)));
/** The height that holds exactly this many rows. */
export const rankingHeightFor = (rows: number, scale = 1) => rows * rankingRowPitch(scale) - 4;

// SVG text cannot shorten itself the way the page's rows do, so a long name is cut to the column by average glyph width.
const fit = (text: string, px: number, size: number) => {
  const n = Math.max(3, Math.floor(px / (size * 0.54)));
  return text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text;
};

/** Words onto lines of at most `max` characters. */
const wrap = (text: string, max: number) =>
  text.split(" ").reduce<string[]>((lines, w) => {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${w}`.length <= max) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
    return lines;
  }, []);

/**
 * The leaderboard as an image exactly `width` by `height`: rank, name, bar and value on each row, like the page's own rows,
 * with as many rows as the height holds. The screenshot editor draws this and exports it, so a taller image shows more models.
 */
export function rankingsImageSvg(
  rows: RankingImageRow[],
  o: {
    width: number;
    height: number;
    scale?: number;
    bg: string;
    ink: string;
    grey: string;
    track: string;
    sans: string;
    mono: string;
    defs?: string;
    /** Names over the extra figures. */ heads?: string[];
    /** One line under the rows: where the figures come from. */ note?: string;
  },
): string {
  const scale = o.scale ?? 1,
    pitch = rankingRowPitch(scale),
    size = 12.5 * scale,
    small = 10.5 * scale,
    bar = Math.round(12 * scale),
    gap = Math.round(10 * scale);
  const rankW = Math.round(24 * scale),
    valueW = Math.round(46 * scale),
    nameW = Math.round(Math.min(220 * scale, Math.max(96 * scale, o.width * 0.27)));
  const extraW = (o.heads ?? []).map((head, k) =>
    Math.ceil(
      Math.max(head.length * small * 0.62, ...rows.map((r) => (r.extra?.[k]?.length ?? 0) * small * 0.64)) + gap,
    ),
  );
  const extras = extraW.reduce((a, b) => a + b, 0),
    top = o.heads?.length ? Math.round(18 * scale) : 0;
  // The note wraps rather than being cut, and the rows give it its room.
  const noteLines = o.note ? wrap(o.note, Math.max(12, Math.floor(o.width / (small * 0.6)))) : [],
    foot = noteLines.length ? Math.ceil(noteLines.length * small * 1.4 + 6 * scale) : 0;
  const barX = rankW + gap + nameW + gap,
    barW = Math.max(24, o.width - barX - gap - valueW - extras);
  const extraAt = (k: number) => o.width - valueW - extraW.slice(k + 1).reduce((a, b) => a + b, 0);
  const heads = o.heads?.length
    ? [...o.heads.map((h, k) => [extraAt(k), h] as const), [o.width, "Score"] as const]
        .map(
          ([x, h]) =>
            `<text x="${x}" y="${small}" text-anchor="end" font-family="${o.mono}" font-size="${small}" fill="${o.grey}">${escapeSvg(h)}</text>`,
        )
        .join("")
    : "";
  const shown = rows.slice(0, rankingRowsFit(o.height - top - foot, scale));
  const note = noteLines
    .map(
      (l, i) =>
        `<text x="0" y="${top + shown.length * pitch + 4 * scale + small + i * small * 1.4}" font-family="${o.mono}" font-size="${small}" fill="${o.grey}">${escapeSvg(l)}</text>`,
    )
    .join("");
  const body = shown
    .map((r, i) => {
      const mid = top + i * pitch + (pitch - 4) / 2,
        base = mid + size * 0.35;
      const effort = r.effort ? ` ${r.effort}` : "",
        name = fit(r.label, nameW - effort.length * small * 0.62, size);
      return (
        `<text x="${rankW}" y="${base}" text-anchor="end" font-family="${o.mono}" font-size="${small}" fill="${o.grey}">${r.rank}</text>` +
        `<text x="${rankW + gap}" y="${base}" font-family="${o.sans}" font-size="${size}" fill="${o.ink}">${escapeSvg(name)}${r.effort ? `<tspan font-family="${o.mono}" font-size="${small}" fill="${o.grey}" dx="${6 * scale}">${escapeSvg(r.effort)}</tspan>` : ""}</text>` +
        `<rect x="${barX}" y="${mid - bar / 2}" width="${barW}" height="${bar}" rx="2" fill="${o.track}"/>` +
        `<rect x="${barX}" y="${mid - bar / 2}" width="${(Math.max(0, Math.min(1, r.share)) * barW).toFixed(1)}" height="${bar}" rx="2" fill="${r.fill}"/>` +
        extraW
          .map(
            (_, k) =>
              `<text x="${extraAt(k)}" y="${base}" text-anchor="end" font-family="${o.mono}" font-size="${small}" fill="${o.grey}">${escapeSvg(r.extra?.[k] ?? "–")}</text>`,
          )
          .join("") +
        `<text x="${o.width}" y="${base}" text-anchor="end" font-family="${o.mono}" font-size="${size}" fill="${o.ink}">${escapeSvg(r.value)}</text>`
      );
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}" viewBox="0 0 ${o.width} ${o.height}">${o.defs ? `<defs>${o.defs}</defs>` : ""}<rect width="${o.width}" height="${o.height}" fill="${o.bg}"/>${heads}${body}${note}</svg>`;
}
