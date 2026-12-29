export function escapeSvg(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );
}

/**
 * Theme colors and faces made safe to put inside a double-quoted attribute of markup that goes into the page. Themes are already
 * validated where they are read (`custom-theme.ts`); this keeps a drawing safe even if one slips through. Quotes within a font
 * list stay, so text can still be measured with it.
 */
export function attrSafe<T>(value: T): T {
  if (typeof value === "string") return value.replace(/["<>&]/g, "") as T;
  if (Array.isArray(value)) return value.map(attrSafe) as T;
  return value && typeof value === "object"
    ? (Object.fromEntries(Object.entries(value).map(([k, v]) => [k, attrSafe(v)])) as T)
    : value;
}

/** From one title line to the next, in title sizes. */
export const TITLE_PITCH = 1.14;
/** An SVG drawn at one size, shown at another: the same picture, enlarged or reduced whole. */
export function scaleSvg(raw: string, width: number, height: number) {
  return raw.replace(/<svg([^>]*)>/, (_, attrs: string) => {
    const w = Number(attrs.match(/\swidth="([\d.]+)/)?.[1] ?? width),
      h = Number(attrs.match(/\sheight="([\d.]+)/)?.[1] ?? height);
    return `<svg${attrs.replace(/\s(width|height|viewBox)="[^"]*"/g, "")} width="${width}" height="${height}" viewBox="0 0 ${w} ${h}">`;
  });
}
/** What frameSvg adds around a plot: padding on each side, then padding, title band and footer. */
export const FRAME_W = 64,
  FRAME_H = 88;

/** Where the image's parts sit when someone has moved them: offsets from the standard layout, the plot's change in size, and text sizes. */
export interface ImagePlace {
  tx?: number;
  ty?: number;
  ts?: number;
  px?: number;
  py?: number;
  pw?: number;
  ph?: number;
  fx?: number;
  fy?: number;
  fs?: number;
}
/** The image and its parts, from the plot as drawn. Text is placed by its baseline. */
export function placeGeometry(plotW: number, plotH: number, p: ImagePlace = {}) {
  const ts = p.ts ?? 24,
    fs = p.fs ?? 11,
    W = Math.round(plotW - (p.pw ?? 0) + FRAME_W),
    H = Math.round(plotH - (p.ph ?? 0) + FRAME_H);
  return {
    W,
    H,
    plot: { x: 32 + (p.px ?? 0), y: 54 + (p.py ?? 0) },
    title: { x: 32 + (p.tx ?? 0), y: 46 + (p.ty ?? 0) + ((ts - 24) * 14) / 24, size: ts },
    foot: { x: 32 + (p.fx ?? 0), y: H - 16 + (p.fy ?? 0), size: fs },
  };
}

/**
 * The link-preview canvas for an image: X crops every card to 1.91:1 and prints its title over the bottom 12%, so the
 * image sits whole inside that shape, above that band, and the theme's background fills the rest.
 */
export function previewCanvas(w: number, h: number) {
  const ratio = 1200 / 630,
    band = 0.12;
  const height = Math.ceil(Math.max(h / (1 - band), w / ratio)),
    width = Math.ceil(height * ratio);
  return { width, height, y: Math.max(0, height - h - Math.max(height * band, (height - h) / 2)) };
}

/**
 * Frames a chart SVG for export: bone background, padding on every side, the chart title in the
 * site serif at top-left, and a quiet source line at bottom-left, so images never start flush at the
 * axis label. `footer: "right"` moves the source line to the bottom-right (link-preview cards
 * overlay a title pill at bottom-left).
 */
export function frameSvg(
  raw: string,
  title: string,
  date?: string,
  pal: { bg: string; ink: string; grey: string } = { bg: "#FBFBF9", ink: "#1A1A1A", grey: "#8A8A80" },
  opts?: { footer?: "left" | "right"; place?: ImagePlace },
) {
  const open = raw.match(/<svg[^>]*>/)?.[0] ?? "";
  const w = Number(open.match(/width="([\d.]+)/)?.[1] ?? 800),
    h = Number(open.match(/height="([\d.]+)/)?.[1] ?? 400);
  const pad = 32,
    g = placeGeometry(w, h, opts?.place),
    { W, H } = g;
  const inner = raw.replace(/^<\?xml[^>]*>\s*/, "").replace(/<svg/, `<svg x="${g.plot.x}" y="${g.plot.y}"`);
  const footerX = opts?.footer === "right" ? W - pad : g.foot.x;
  const anchor = opts?.footer === "right" ? ` text-anchor="end"` : "";
  // A heading wrapped by the editor arrives with its line breaks.
  const lines = title
    .split("\n")
    .map(
      (line, i) =>
        `<text x="${g.title.x}" y="${g.title.y + i * g.title.size * TITLE_PITCH}" font-family="Newsreader, Georgia, serif" font-size="${g.title.size}" fill="${pal.ink}">${escapeSvg(line)}</text>`,
    )
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${pal.bg}"/>` +
    lines +
    inner +
    `<text x="${footerX}" y="${g.foot.y}"${anchor} font-family="JetBrains Mono, Menlo, monospace" font-size="${g.foot.size}" fill="${pal.grey}">mypriors.com${date ? ` · ${escapeSvg(date)}` : ""}</text></svg>`
  );
}

/**
 * Crops empty space off the right of a chart SVG. Plots reserve room on the right for labels that may
 * run past the last mark, so an export often has a blank band there. The svg is measured in the
 * browser; whatever is drawn (marks, labels, axis titles) keeps `margin` px, and a full-width background rect does not count.
 */
export function trimRight(svg: string, margin = 10): string {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none";
  host.innerHTML = svg.replace(/^<\?xml[^>]*>\s*/, "");
  document.body.appendChild(host);
  try {
    const root = host.querySelector("svg");
    if (!root) return svg;
    const w = Number(root.getAttribute("width")),
      h = Number(root.getAttribute("height"));
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0) return svg;
    const left = root.getBoundingClientRect().left;
    let right = 0;
    for (const el of root.querySelectorAll("path,text,circle,line,polyline,polygon,ellipse,rect,image")) {
      if (
        el.getAttribute("opacity") === "0" ||
        (el.getAttribute("fill") === "none" && (!el.getAttribute("stroke") || el.getAttribute("stroke") === "none"))
      )
        continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (el.tagName === "rect" && r.width >= w * 0.98) continue;
      right = Math.max(right, r.right - left);
    }
    const next = Math.ceil(right + margin);
    if (!right || next >= w) return svg;
    return svg.replace(/<svg[^>]*>/, (open) =>
      open.replace(/width="[\d.]+"/, `width="${next}"`).replace(/viewBox="[^"]*"/, `viewBox="0 0 ${next} ${h}"`),
    );
  } finally {
    host.remove();
  }
}
