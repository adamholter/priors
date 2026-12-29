import { FRAME_H, FRAME_W, type ImagePlace } from "../components/chart/export-frame";
import type { ZoomBox } from "../components/chart/chart-zoom";
import { nameShare, type LabelPlace } from "../components/chart/scatter-option";

/** What a screenshot link remembers: crop size, theme, title and the chart settings it overrides. Carried in `xe`. */
export interface EditorView {
  /** Text relative to the original page plot. Preset posters use the area-based text scale instead. */
  pageText?: number;
  nameFraction?: number;
  /** Opened from a page that names models best score first: the names slider keeps that order. */ bestFirst?: boolean;
  zoomBox?: ZoomBox;
  scale?: "log" | "linear";
  frontier?: boolean;
  links?: boolean;
  guides?: boolean;
  density?: number;
  labelScale?: number;
  allModels?: boolean;
  grid?: boolean;
  paretoOnly?: boolean;
  /** Model names arranged by hand, by variant id. */ names?: Record<string, LabelPlace>;
  /** Cost or time per task in a tall picture: one Pareto each for the two leading labs and one for the rest. Left out in the editor means a tall picture splits (`splitShown`). */ split?: boolean;
  /** Set by the desktop editor: the text size picked (1 is standard). The chart is then drawn small and enlarged to match the picture (`plotZoom`). */ text?: number;
}
/** `heading` is the title as drawn (custom title, else the chart name), so a link preview prints exactly what the image did. */
export interface EditorState {
  w: number;
  h: number;
  ratio?: string;
  theme?: string;
  title?: string;
  heading?: string;
  view?: EditorView;
  /** Parts of the image that were moved or resized. */ place?: ImagePlace;
}
const PLACE_KEYS = ["tx", "ty", "ts", "px", "py", "pw", "ph", "fx", "fy", "fs"] as const;

export const EDITOR_RATIOS: { id: string; label: string; r?: number }[] = [
  { id: "free", label: "Free" },
  { id: "16:9", label: "16:9", r: 16 / 9 },
  { id: "3:2", label: "3:2", r: 3 / 2 },
  { id: "4:3", label: "4:3", r: 4 / 3 },
  { id: "1:1", label: "1:1", r: 1 },
  { id: "4:5", label: "4:5", r: 4 / 5 },
  { id: "9:16", label: "9:16", r: 9 / 16 },
];
export const ratioOf = (id?: string) => EDITOR_RATIOS.find((r) => r.id === id)?.r;
/** The finished picture's size for each shape: about the same area, so type stays the same size against the picture whatever its shape. */
export const DESIGN: Record<string, { w: number; h: number }> = {
  "16:9": { w: 960, h: 540 },
  "3:2": { w: 888, h: 592 },
  "4:3": { w: 840, h: 630 },
  "1:1": { w: 720, h: 720 },
  "4:5": { w: 640, h: 800 },
  "9:16": { w: 540, h: 960 },
};
/** The plot a shape's picture holds. */
export const designSize = (ratio: string) => {
  const d = DESIGN[ratio];
  return d ? { w: d.w - FRAME_W, h: d.h - FRAME_H } : undefined;
};
export const TEXT_RANGE = { min: 0.7, max: 1.8 };
/** How far a scaled picture's chart is enlarged: larger pictures and larger text draw it smaller first. It never leaves the chart too small to lay out. */
export function plotZoom(w: number, h: number, text: number) {
  const u = Math.sqrt((w + FRAME_W) * (h + FRAME_H)) / 720;
  return Math.round(Math.max(0.8, Math.min(1.3 * u * text, w / 330, h / (350 / Math.max(1, text)))) * 1000) / 1000;
}
export const EDITOR_MIN = { w: 320, h: 220 },
  EDITOR_MAX = 2400;
/** A picture clearly taller than wide, with its title and footer: the shapes a Pareto can split by lab in. */
export const isTall = (w: number, h: number) => (h + FRAME_H) / (w + FRAME_W) >= 1.2;
/** Whether the editor's picture is split: only a tall one, where it is the default. A reopened link keeps what it showed until its shape changes. */
export function splitShown(o: {
  splittable?: boolean;
  picked?: boolean;
  w: number;
  h: number;
  /** The size a link opened at. */ linked?: { w: number; h: number };
}) {
  if (!o.splittable || !isTall(o.w, o.h)) return false;
  return o.picked ?? !(o.linked && o.linked.w === o.w && o.linked.h === o.h);
}
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));
/** A link carries this many arranged names at most. */
const NAMES_MAX = 60;
/** `nm`: one row per name, [id, dx, dy, size, 1 hidden or 2 shown]. */
function packNames(names: EditorView["names"]) {
  const round = (n?: number) => (n == null ? null : Math.round(n * 10) / 10),
    rows = Object.entries(names ?? {})
      .slice(0, NAMES_MAX)
      .map(([id, o]) => [
        id,
        round(o.dx),
        round(o.dy),
        o.size == null ? null : Math.round(o.size * 100) / 100,
        o.hidden ? 1 : o.show ? 2 : 0,
      ]);
  return rows.length ? rows : undefined;
}
const num = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;

/** A plain chart link's display toggles (`xv`): frontier, effort lines, guides as 0/1, then the "Model names" share (`nameShare`, as a percent), then the background grid, then `p` for Pareto-optimal models only. The preview redraws with them.
 * 45 was the old names slider's default, which old links carry and which now reads as "all that fit", so a new 45 is written as 46. */
export function viewParam(v: {
  frontier: boolean;
  links: boolean;
  guides?: boolean;
  density: number;
  grid?: boolean;
  paretoOnly?: boolean;
}): string {
  const names = Math.round(v.density * 100);
  return `${+v.frontier}${+v.links}${v.guides === false ? 0 : 1}-${names === 45 ? 46 : names}${v.grid === undefined ? "" : `-${+v.grid}`}${v.paretoOnly ? "-p" : ""}`;
}
export function readViewParam(raw: string | null | undefined): EditorView | undefined {
  const m = raw?.match(/^([01])([01])([01])-(\d{1,3})(?:-([01]))?(-p)?$/);
  return m
    ? {
        frontier: m[1] === "1",
        links: m[2] === "1",
        guides: m[3] === "1",
        density: nameShare(Math.min(100, Number(m[4])) / 100),
        ...(m[5] ? { grid: m[5] === "1" } : {}),
        ...(m[6] ? { paretoOnly: true } : {}),
      }
    : undefined;
}

export function clampSize(w: number, h: number) {
  return { w: clamp(w, EDITOR_MIN.w, EDITOR_MAX), h: clamp(h, EDITOR_MIN.h, EDITOR_MAX) };
}

/** The plot size whose finished image (plot, title and footer) has this ratio. When the height would leave its limits, the width gives way so the ratio holds. */
export function sizeForRatio(width: number, r: number) {
  const w = clamp(width, EDITOR_MIN.w, EDITOR_MAX),
    h = clamp((w + FRAME_W) / r - FRAME_H, EDITOR_MIN.h, EDITOR_MAX);
  return { w: Math.round((h + FRAME_H) * r - FRAME_W), h };
}

export function encodeEditor(s: EditorState): string {
  const v = s.view ?? {};
  const out: Record<string, unknown> = {
    w: s.w,
    h: s.h,
    r: s.ratio && s.ratio !== "free" ? s.ratio : undefined,
    t: s.theme,
    ti: s.title || undefined,
    hd: s.heading && s.heading !== s.title ? s.heading : undefined,
    am: v.allModels ? 1 : undefined,
    po: v.paretoOnly ? 1 : undefined,
    pt: v.pageText,
    nf: v.nameFraction,
    bf: v.bestFirst ? 1 : undefined,
    zb: v.zoomBox && [...v.zoomBox.x, ...v.zoomBox.y],
    nm: packNames(v.names),
    sp: v.split == null ? undefined : +v.split,
    tx: v.text,
    sc: v.scale,
    fr: v.frontier == null ? undefined : +v.frontier,
    ln: v.links == null ? undefined : +v.links,
    gd: v.guides == null ? undefined : +v.guides,
    de: v.density,
    ls: v.labelScale,
  };
  if (s.place && PLACE_KEYS.some((k) => s.place![k] != null))
    out.pl = PLACE_KEYS.map((k) => (s.place![k] == null ? null : Math.round(s.place![k]! * 10) / 10));
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return btoa(unescape(encodeURIComponent(JSON.stringify(out))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Anything that does not parse is ignored (null), so a mangled link still opens the page. */
export function decodeEditor(raw: string | null | undefined): EditorState | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(decodeURIComponent(escape(atob(raw.replace(/-/g, "+").replace(/_/g, "/"))))) as Record<
      string,
      unknown
    >;
    if (!o || typeof o !== "object" || typeof o.w !== "number" || typeof o.h !== "number") return null;
    const ratio = typeof o.r === "string" ? ratioOf(o.r) : undefined;
    const { w, h } = ratio ? sizeForRatio(o.w, ratio) : clampSize(o.w, o.h);
    const view: EditorView = {};
    if (o.sc === "log" || o.sc === "linear") view.scale = o.sc;
    if (o.fr != null) view.frontier = !!o.fr;
    if (o.ln != null) view.links = !!o.ln;
    if (o.gd != null) view.guides = !!o.gd;
    if (o.am) view.allModels = true;
    if (o.po) view.paretoOnly = true;
    const nf = num(o.nf, 0, 1);
    if (nf != null) view.nameFraction = nf;
    if (o.bf) view.bestFirst = true;
    if (
      Array.isArray(o.zb) &&
      o.zb.length === 4 &&
      o.zb.every((v) => typeof v === "number" && Math.abs(v) <= Number.MAX_SAFE_INTEGER)
    ) {
      const [left, right, low, high] = o.zb;
      if (left < right && low < high) view.zoomBox = { x: [left, right], y: [low, high] };
    }
    if (o.sp != null) view.split = !!o.sp;
    if (Array.isArray(o.nm)) {
      const names = (o.nm as unknown[]).slice(0, NAMES_MAX).flatMap((row): [string, LabelPlace][] => {
        if (!Array.isArray(row) || typeof row[0] !== "string" || !row[0] || row[0].length > 160) return [];
        const [id, x, y, z, flag] = row as [string, unknown, unknown, unknown, unknown],
          dx = num(x, -EDITOR_MAX, EDITOR_MAX),
          size = num(z, 0.5, 3);
        return [
          [
            id,
            {
              ...(dx == null ? {} : { dx, dy: num(y, -EDITOR_MAX, EDITOR_MAX) ?? 0 }),
              ...(size == null ? {} : { size }),
              ...(flag === 1 ? { hidden: true } : flag === 2 ? { show: true } : {}),
            },
          ],
        ];
      });
      if (names.length) view.names = Object.fromEntries(names);
    }
    const place: ImagePlace = {};
    if (Array.isArray(o.pl))
      PLACE_KEYS.forEach((k, i) => {
        const v = num(
          (o.pl as unknown[])[i],
          k === "ts" ? 10 : k === "fs" ? 8 : -EDITOR_MAX,
          k === "ts" ? 120 : k === "fs" ? 48 : EDITOR_MAX,
        );
        if (v != null) place[k] = v;
      });
    // The plot is the crop plus pw and ph: keep that sum inside the editor's limits, so a link cannot ask for a larger render.
    if (place.pw != null) place.pw = Math.min(EDITOR_MAX - w, Math.max(EDITOR_MIN.w - w, place.pw));
    if (place.ph != null) place.ph = Math.min(EDITOR_MAX - h, Math.max(EDITOR_MIN.h - h, place.ph));
    const de = num(o.de, 0, 1),
      ls = num(o.ls, 0.75, 3),
      tx = num(o.tx, TEXT_RANGE.min, TEXT_RANGE.max);
    const pageText = num(o.pt, TEXT_RANGE.min, TEXT_RANGE.max);
    if (tx != null) view.text = tx;
    else if (pageText != null) view.pageText = pageText;
    if (de != null) view.density = de;
    if (ls != null) view.labelScale = ls;
    return {
      w,
      h,
      ratio: typeof o.r === "string" && ratioOf(o.r) ? o.r : undefined,
      theme: typeof o.t === "string" ? o.t.slice(0, o.t.startsWith("u.") ? 8000 : 24) : undefined,
      title: typeof o.ti === "string" ? o.ti.slice(0, 120) : undefined,
      heading:
        typeof o.hd === "string" ? o.hd.slice(0, 120) : typeof o.ti === "string" ? o.ti.slice(0, 120) : undefined,
      view,
      ...(Object.keys(place).length ? { place } : {}),
    };
  } catch {
    return null;
  }
}
