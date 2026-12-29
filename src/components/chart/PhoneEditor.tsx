"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity -- gestures move the image from one mutable object, outside React, at the finger's rate. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ECharts } from "echarts";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconAspectRatio,
  IconChartDots,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLink,
  IconMinus,
  IconPalette,
  IconPlus,
  IconRestore,
  IconTags,
  IconTrash,
  IconTypography,
  IconWand,
  IconX,
  IconZoomOut,
} from "@tabler/icons-react";
import { LIBRARY_CHOICES, PAGE_PRESETS, THEME_CHOICES, themeById } from "@/lib/page-presets";
import {
  EDITOR_RATIOS,
  isTall,
  plotZoom,
  ratioOf,
  sizeForRatio,
  splitShown,
  type EditorState,
  type EditorView,
} from "@/lib/export-editor";
import { PLACE_DEFAULT, cleanPlace } from "@/lib/canvas-editor";
import { copyLink } from "@/lib/short-link";
import { ChartPaletteContext, paletteFor, useChartPalette } from "./echarts";
import { ChartShare } from "./ChartShare";
import { TITLE_PITCH, placeGeometry, type ImagePlace } from "./export-frame";
import { labelScale } from "./label-size";
import type { LabelPlace, ScatterView } from "./scatter-option";
import type { ChartGeometry } from "./scatter/use-guides";
import type { EditorProps } from "./ExportEditor";
import { SERIF } from "./poster";
import { measure as lineWidth } from "./poster-parts";
import { scaledLayout } from "./scaled-layout";
import { ZoomedPlot } from "./zoomed-plot";
import "./phone-editor.css";

type Doc = {
  w: number;
  h: number;
  ratio: string;
  theme: string;
  title: string;
  place: Required<ImagePlace>;
  view: EditorView;
};
type History = { past: Doc[]; now: Doc; future: Doc[] };
type Target =
  { kind: "name"; id: string } | { kind: "dot"; id: string } | { kind: "title" } | { kind: "foot" } | { kind: "plot" };
type Part = "title" | "foot" | "plot";
type XY = { x: number; y: number };
type Rect = XY & { w: number; h: number };
type Cam = { x: number; y: number; s: number };
type NameDrag = {
  type: "name";
  id: string;
  offset: XY;
  center: XY;
  w: number;
  h: number;
  text: string;
  font: number;
  over: boolean;
};
type PartDrag = { type: Part; from: XY; start: Doc["place"]; now: Doc["place"] };
type Gesture = {
  pointers: Map<number, XY>;
  cam: Cam;
  fit: Cam;
  zoomed: boolean;
  mode: "idle" | "pending" | "drag" | "pan" | "pinch" | "done";
  start: XY;
  last: XY;
  target: Target | null;
  drag: NameDrag | PartDrag | null;
  pinch?: { d: number; mid: XY; cam: Cam; ts?: number };
  pinchTs?: number;
  timer?: number;
  tween?: number;
  edge?: number;
  lastTap: number;
};
type Sheet = "shape" | "look" | "names" | "chart" | "title" | "foot";

const THEMES = [
  { id: "site", name: "Page" },
  ...[...THEME_CHOICES, PAGE_PRESETS.find((p) => p.id === "night")!].map((p) => ({ id: p.id, name: p.name })),
];
const MORE_THEMES = LIBRARY_CHOICES.map((p) => ({ id: p.id, name: p.name }));
const SHEETS: Record<Sheet, string> = {
  shape: "Shape",
  look: "Theme",
  names: "Names",
  chart: "Chart",
  title: "Title",
  foot: "Footer",
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
const toRect = (p: XY, r: Rect) =>
  Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h));
const same = (a: Target | null, b: Target | null) =>
  a?.kind === b?.kind && (a && "id" in a ? a.id : "") === (b && "id" in b ? b.id : "");
const buzz = (ms = 8) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no motor */
  }
};
/** A picture scaled in the desktop editor: how much its chart is enlarged, and the title lines and spacing its text size gives it. */
const zoomOf = (d: Doc) => (d.view.text != null ? plotZoom(d.w, d.h, d.view.text) : (d.view.pageText ?? 1));
const layoutOf = (d: Doc, name: string) =>
  d.view.text != null
    ? scaledLayout(d.w, d.h, d.view.text, d.title.trim() || name, (line, size) => lineWidth(line, size, SERIF))
    : null;
const SLOP = 5,
  TITLE_RISE = 5 / 6,
  TITLE_LINE = TITLE_PITCH,
  FOOT_RISE = 8 / 11,
  FOOT_LINE = 14 / 11;

/**
 * The screenshot editor for fingers: everything in the image is dragged where it should go. A name drags freely (or onto the bin),
 * a tap picks it, two fingers zoom, a long press moves the chart. It reads and writes the same state and link as `CanvasEditor`.
 */
export default function PhoneEditor({
  name,
  initial,
  base,
  showScale,
  onClose,
  link,
  plot,
  defaultScale = "linear",
  controls = "scatter",
  splittable,
  report,
}: EditorProps & { report: (state: EditorState) => void }) {
  const scatter = controls === "scatter";
  const [start] = useState<Doc>(() => ({
    w: initial.w,
    h: initial.h,
    ratio: initial.ratio ?? "free",
    theme: initial.theme ?? "site",
    title: initial.title ?? "",
    place: { ...PLACE_DEFAULT, ...initial.place },
    view: initial.view ?? {},
  }));
  const [hist, setHist] = useState<History>({ past: [], now: start, future: [] }),
    doc = hist.now,
    merged = useRef({ key: "", at: 0 });
  /** One undo step per gesture; a run of the same kind of change (a slider, typing) stays one step. */
  const commit = useCallback((next: Doc, merge?: string) => {
    const now = Date.now(),
      join = !!merge && merged.current.key === merge && now - merged.current.at < 700;
    merged.current = { key: merge ?? "", at: now };
    setHist((h) =>
      JSON.stringify(h.now) === JSON.stringify(next)
        ? h
        : { past: join ? h.past : [...h.past.slice(-80), h.now], now: next, future: [] },
    );
  }, []);
  const undo = () => {
    merged.current.key = "";
    setSelected(null);
    setHist((h) =>
      h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] } : h,
    );
  };
  const redo = () => {
    merged.current.key = "";
    setSelected(null);
    setHist((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h));
  };

  const site = useChartPalette(),
    preset = doc.theme === "site" ? undefined : themeById(doc.theme),
    pal = preset ? paletteFor(preset) : site;
  const plotW = doc.w + doc.place.pw,
    plotH = doc.h + doc.place.ph,
    geo0 = placeGeometry(plotW, plotH, doc.place),
    heading = layoutOf(doc, name)?.heading ?? (doc.title.trim() || name);
  const [selected, setSelected] = useState<Target | null>(null),
    [lifted, setLifted] = useState<string | null>(null),
    [dragKind, setDragKind] = useState<"name" | Part | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null),
    [zoomed, setZoomed] = useState(false),
    [copied, setCopied] = useState(false),
    [moreThemes, setMoreThemes] = useState(() => MORE_THEMES.some((t) => t.id === start.theme));
  const [, setDrawn] = useState(0);

  // The chart redraws only when something it draws changes: moving a finger must not lay it out again.
  const names = lifted ? { ...doc.view.names, [lifted]: { hidden: true } } : doc.view.names;
  const canSplit = !!splittable && isTall(doc.w, doc.h),
    split = splitShown({
      splittable,
      picked: doc.view.split,
      w: doc.w,
      h: doc.h,
      linked: initial.heading === undefined ? undefined : start,
    });
  const viewKey = JSON.stringify({ ...doc.view, names, split });
  const view = useMemo(() => {
    const out: ScatterView = { ...base, still: true };
    for (const [k, v] of Object.entries(JSON.parse(viewKey) as EditorView))
      if (v !== undefined) (out as unknown as Record<string, unknown>)[k] = v;
    return out;
  }, [base, viewKey]);

  const dialog = useRef<HTMLDialogElement>(null),
    stage = useRef<HTMLDivElement>(null),
    world = useRef<HTMLDivElement>(null),
    plotEl = useRef<HTMLDivElement>(null),
    titleEl = useRef<HTMLDivElement>(null),
    footEl = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null),
    lead = useRef<SVGLineElement>(null),
    ring = useRef<SVGCircleElement>(null),
    sel = useRef<HTMLDivElement>(null),
    pop = useRef<HTMLDivElement>(null),
    trash = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null),
    provided = useRef<(() => string | undefined) | null>(null),
    geom = useRef<ChartGeometry | null>(null),
    family = useRef("system-ui, sans-serif"),
    measure = useRef<CanvasRenderingContext2D | null>(null);
  const g = useRef<Gesture>({
    pointers: new Map(),
    cam: { x: 0, y: 0, s: 1 },
    fit: { x: 0, y: 0, s: 1 },
    zoomed: false,
    mode: "idle",
    start: { x: 0, y: 0 },
    last: { x: 0, y: 0 },
    target: null,
    drag: null,
    lastTap: 0,
  });
  const docRef = useRef(doc),
    selRef = useRef(selected);
  docRef.current = doc;
  selRef.current = selected;
  const getSvg = () => provided.current?.() ?? chartRef.current?.renderToSVGString();

  const state = (): EditorState => ({
    w: doc.w,
    h: doc.h,
    ratio: doc.ratio,
    theme: doc.theme === "site" ? undefined : doc.theme,
    title: doc.title.trim() || undefined,
    heading,
    place: cleanPlace(doc.place),
    view: {
      scale: showScale ? view.scale : undefined,
      frontier: !!view.frontier,
      links: !!view.links,
      guides: view.guides !== false,
      density: view.density,
      nameFraction: view.nameFraction,
      bestFirst: view.bestFirst,
      zoomBox: view.zoomBox,
      labelScale: view.labelScale,
      allModels: view.allModels || undefined,
      paretoOnly: view.paretoOnly || undefined,
      split: splittable ? split : undefined,
      names: doc.view.names,
      text: doc.view.text,
      pageText: doc.view.pageText,
    },
  });
  useEffect(() => {
    report(state());
  });
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  // ---- geometry, all in the stage's pixels unless said otherwise ----
  const parts = () => {
    const d = docRef.current,
      pw = d.w + d.place.pw,
      ph = d.h + d.place.ph;
    return { pw, ph, g: placeGeometry(pw, ph, d.place) };
  };
  const fromImage = (p: XY): XY => ({
    x: g.current.cam.x + p.x * g.current.cam.s,
    y: g.current.cam.y + p.y * g.current.cam.s,
  });
  const toImage = (p: XY): XY => ({
    x: (p.x - g.current.cam.x) / g.current.cam.s,
    y: (p.y - g.current.cam.y) / g.current.cam.s,
  });
  const fromPlot = (p: XY): XY => {
    const o = parts().g.plot,
      k = zoomOf(docRef.current);
    return fromImage({ x: o.x + p.x * k, y: o.y + p.y * k });
  };
  const imageRect = (r: Rect): Rect => ({ ...fromImage(r), w: r.w * g.current.cam.s, h: r.h * g.current.cam.s });
  const dotAt = (id: string) => geom.current?.dots.find((d) => d.id === id);
  const textWidth = (text: string, font: number) => {
    const c = (measure.current ??= document.createElement("canvas").getContext("2d"));
    if (!c) return text.length * font * 0.58;
    c.font = `500 ${font}px ${family.current}`;
    return c.measureText(text).width;
  };
  const fontOf = (id: string) => (geom.current?.font ?? 10.5) * (docRef.current.view.names?.[id]?.size ?? 1);
  /** A name's box in plot pixels: where it was put, or where the layout set it. */
  function nameBox(id: string): Rect | null {
    const o = docRef.current.view.names?.[id],
      dot = dotAt(id);
    if (o?.hidden || !dot) return null;
    const font = fontOf(id),
      w = textWidth(dot.name, font),
      h = font * 1.25;
    if (o?.dx != null) return { x: dot.x + o.dx - w / 2, y: dot.y + (o.dy ?? 0) - h / 2, w, h };
    const at = geom.current?.labels.find((l) => l.id === id);
    if (!at) return null;
    return { x: at.align === "left" ? at.x : at.x - w, y: at.y - h / 2, w, h };
  }
  const named = () => (geom.current?.dots ?? []).flatMap((d) => (nameBox(d.id) ? [d.id] : []));
  function targetRect(t: Target): Rect | null {
    const p = parts();
    if (t.kind === "name" || t.kind === "dot") {
      const b = nameBox(t.id),
        k = g.current.cam.s * zoomOf(docRef.current);
      if (b) return { ...fromPlot(b), w: b.w * k, h: b.h * k };
      const d = dotAt(t.id);
      if (!d) return null;
      const c = fromPlot(d);
      return { x: c.x - 9, y: c.y - 9, w: 18, h: 18 };
    }
    if (t.kind === "title")
      return imageRect({
        x: p.g.title.x,
        y: p.g.title.y - p.g.title.size * TITLE_RISE,
        w: titleEl.current?.offsetWidth ?? 120,
        h: titleEl.current?.offsetHeight ?? p.g.title.size * TITLE_LINE,
      });
    if (t.kind === "foot")
      return imageRect({
        x: p.g.foot.x,
        y: p.g.H - 16 + docRef.current.place.fy - p.g.foot.size * FOOT_RISE,
        w: footEl.current?.offsetWidth ?? 80,
        h: p.g.foot.size * FOOT_LINE,
      });
    return imageRect({ x: p.g.plot.x, y: p.g.plot.y, w: p.pw, h: p.ph });
  }
  /** What a fingertip at `p` means: the nearest name or dot within reach, else the title, footer or chart. */
  function hit(p: XY): Target | null {
    let near: { id: string; d: number } | undefined, dot: { id: string; d: number } | undefined;
    for (const id of named()) {
      const r = targetRect({ kind: "name", id });
      if (!r) continue;
      const d = toRect(p, r);
      if (!near || d < near.d) near = { id, d };
    }
    for (const q of geom.current?.dots ?? []) {
      const d = dist(p, fromPlot(q));
      if (!dot || d < dot.d) dot = { id: q.id, d };
    }
    for (const kind of ["title", "foot"] as const) {
      const r = targetRect({ kind });
      if (r && toRect(p, r) <= 9) return { kind };
    }
    if (near && near.d <= 22 && (!dot || near.d <= dot.d + 6)) return { kind: "name", id: near.id };
    if (dot && dot.d <= 20) return nameBox(dot.id) ? { kind: "name", id: dot.id } : { kind: "dot", id: dot.id };
    if (near && near.d <= 26) return { kind: "name", id: near.id };
    const area = targetRect({ kind: "plot" })!;
    return toRect(p, area) === 0 ? { kind: "plot" } : null;
  }
  const point = (e: { clientX: number; clientY: number }): XY => {
    const b = stage.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  // ---- drawing the overlay ----
  const put = (el: HTMLElement | null, r: Rect | null) => {
    if (!el) return;
    el.hidden = !r;
    if (r) {
      el.style.transform = `translate3d(${r.x}px,${r.y}px,0)`;
      el.style.width = `${r.w}px`;
      el.style.height = `${r.h}px`;
    }
  };
  function paint() {
    const st = stage.current,
      w = world.current;
    if (!st || !w) return;
    const m = g.current,
      c = m.cam;
    w.style.transform = `translate3d(${c.x}px,${c.y}px,0) scale(${c.s})`;
    const t = selRef.current,
      r = t && !m.drag ? targetRect(t) : null,
      box = r ? { x: r.x - 5, y: r.y - 4, w: r.w + 10, h: r.h + 8 } : null;
    put(sel.current, box);
    if (pop.current) {
      pop.current.hidden = !box;
      if (box) {
        const pw = pop.current.offsetWidth,
          ph = pop.current.offsetHeight;
        pop.current.style.transform = `translate3d(${clamp(box.x + box.w / 2 - pw / 2, 6, Math.max(6, st.clientWidth - pw - 6))}px,${box.y - ph - 10 < 6 ? box.y + box.h + 12 : box.y - ph - 10}px,0)`;
      }
    }
    const d = m.drag,
      n = d?.type === "name" ? d : null;
    if (ghost.current) {
      ghost.current.hidden = !n;
      if (n) {
        const k = c.s * (m.zoomed ? 1.08 : 1.35) * (n.over ? 0.7 : 1);
        ghost.current.style.fontSize = `${n.font * k}px`;
        ghost.current.style.transform = `translate3d(${n.center.x}px,${n.center.y}px,0) translate(-50%,-50%)`;
        ghost.current.textContent = n.text;
        ghost.current.dataset.over = n.over ? "1" : "";
      }
    }
    const dot = n ? dotAt(n.id) : undefined,
      at = dot ? fromPlot(dot) : null;
    if (ring.current) {
      ring.current.style.display = at ? "" : "none";
      if (at) {
        ring.current.setAttribute("cx", `${at.x}`);
        ring.current.setAttribute("cy", `${at.y}`);
      }
    }
    if (lead.current) {
      const show = !!(at && n && dist(at, n.center) > 24);
      lead.current.style.display = show ? "" : "none";
      if (show) {
        lead.current.setAttribute("x1", `${at!.x}`);
        lead.current.setAttribute("y1", `${at!.y}`);
        lead.current.setAttribute("x2", `${n!.center.x}`);
        lead.current.setAttribute("y2", `${n!.center.y}`);
      }
    }
  }
  const fitCam = (): Cam => {
    const st = stage.current!,
      p = parts().g,
      s = Math.min((st.clientWidth - 16) / p.W, (st.clientHeight - 16) / p.H);
    return { s, x: (st.clientWidth - p.W * s) / 2, y: (st.clientHeight - p.H * s) / 2 };
  };
  function glide(to: Cam) {
    const m = g.current,
      from = { ...m.cam },
      t0 = performance.now(),
      still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    cancelAnimationFrame(m.tween ?? 0);
    const step = (now: number) => {
      const k = still ? 1 : Math.min(1, (now - t0) / 280),
        e = 1 - (1 - k) ** 3;
      m.cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: from.s + (to.s - from.s) * e };
      paint();
      if (k < 1) m.tween = requestAnimationFrame(step);
    };
    m.tween = requestAnimationFrame(step);
  }
  const home = (animate = true) => {
    const m = g.current;
    m.fit = fitCam();
    m.zoomed = false;
    setZoomed(false);
    if (animate) glide(m.fit);
    else {
      m.cam = { ...m.fit };
      paint();
    }
  };

  // The stage refits when it or the image changes shape; a zoomed view stays where the person left it.
  useEffect(() => {
    const st = stage.current;
    if (!st) return;
    const ro = new ResizeObserver(() => {
      const m = g.current;
      m.fit = fitCam();
      if (!m.zoomed) m.cam = { ...m.fit };
      paint();
    });
    ro.observe(st);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const m = g.current;
    if (!stage.current) return;
    m.fit = fitCam();
    if (!m.zoomed) glide(m.fit);
  }, [doc.w, doc.h]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    paint();
  });

  const onGeometry = useCallback((next: ChartGeometry) => {
    geom.current = next;
    const text = [...(plotEl.current?.querySelectorAll<SVGTextElement>("svg text") ?? [])].find((el) =>
      next.dots.some((d) => d.name === el.textContent),
    );
    if (text) family.current = getComputedStyle(text).fontFamily || family.current;
    if (!g.current.drag) paint();
    setDrawn((n) => n + 1);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- edits ----
  const edit = (patch: Partial<Doc>, merge?: string) => commit({ ...docRef.current, ...patch }, merge);
  const set = (patch: EditorView, merge?: string) => edit({ view: { ...docRef.current.view, ...patch } }, merge);
  const nameEdit = (id: string, patch: LabelPlace | null, merge?: string) => {
    const next = { ...docRef.current.view.names };
    if (patch) next[id] = patch;
    else delete next[id];
    set({ names: Object.keys(next).length ? next : undefined }, merge);
  };
  const placeEdit = (patch: Partial<Doc["place"]>, merge?: string) =>
    edit({ place: { ...docRef.current.place, ...patch } }, merge);
  const showName = (id: string) => nameEdit(id, { ...docRef.current.view.names?.[id], hidden: false, show: true });
  const grow = (id: string, k: number) => {
    const o = docRef.current.view.names?.[id] ?? {};
    nameEdit(
      id,
      { ...o, show: true, hidden: false, size: Math.round(clamp((o.size ?? 1) * k, 0.75, 2.4) * 100) / 100 },
      "size",
    );
  };
  const hide = (id: string) => {
    buzz();
    nameEdit(id, { hidden: true });
    setSelected(null);
  };
  /** A new title or shape gives a scaled picture its title lines and spacing again. */
  const relay = (patch: Partial<Doc>, merge?: string) => {
    const next = { ...docRef.current, ...patch };
    edit({ ...patch, place: { ...next.place, ...layoutOf(next, name)?.place } }, merge);
  };
  const shape = (id: string) => {
    const r = ratioOf(id);
    relay({ ratio: id, ...(r ? sizeForRatio(start.w, r) : { w: start.w, h: start.h }) });
  };

  // ---- dragging ----
  function startName(id: string, p: XY) {
    const m = g.current,
      b = nameBox(id),
      d = dotAt(id);
    if (!d) return;
    const k = zoomOf(docRef.current),
      font = fontOf(id) * k,
      w = b ? b.w * k : textWidth(d.name, font),
      h = b ? b.h * k : font * 1.25,
      c = fromPlot(b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : d);
    // A lifted name rides above the fingertip, so it is never under the thing moving it.
    const offset = { x: clamp(c.x - p.x, -30, 30), y: Math.min(c.y - p.y, m.zoomed ? -44 : -56) };
    m.drag = {
      type: "name",
      id,
      offset,
      center: { x: p.x + offset.x, y: p.y + offset.y },
      w,
      h,
      text: d.name,
      font,
      over: false,
    };
    m.mode = "drag";
    setSelected(null);
    setLifted(id);
    setDragKind("name");
    setSheet(null);
    buzz(10);
    paint();
  }
  function startPart(of: Part, p: XY) {
    const m = g.current,
      from = { ...docRef.current.place };
    m.drag = { type: of, from: p, start: from, now: from };
    m.mode = "drag";
    setSelected(null);
    setDragKind(of);
    setSheet(null);
    buzz(10);
  }
  /** Moves the parts of the image straight in the page, so the chart is not redrawn until the finger lifts. */
  function showPlace(p: Doc["place"]) {
    const d = docRef.current,
      geo = placeGeometry(d.w + p.pw, d.h + p.ph, p);
    if (titleEl.current)
      Object.assign(titleEl.current.style, {
        left: `${geo.title.x}px`,
        top: `${geo.title.y - geo.title.size * TITLE_RISE}px`,
        fontSize: `${geo.title.size}px`,
        lineHeight: `${geo.title.size * TITLE_LINE}px`,
      });
    if (footEl.current)
      Object.assign(footEl.current.style, {
        left: `${geo.foot.x}px`,
        top: `${geo.H - 16 + p.fy - geo.foot.size * FOOT_RISE}px`,
        fontSize: `${geo.foot.size}px`,
        lineHeight: `${geo.foot.size * FOOT_LINE}px`,
      });
    if (plotEl.current) Object.assign(plotEl.current.style, { left: `${geo.plot.x}px`, top: `${geo.plot.y}px` });
  }
  const binned = (p: XY) =>
    scatter && Math.hypot(p.x - stage.current!.clientWidth / 2, p.y - (stage.current!.clientHeight - 40)) < 54;
  function moveDrag(p: XY) {
    const m = g.current,
      d = m.drag,
      st = stage.current;
    if (!d || !st) return;
    if (d.type === "name") {
      const area = targetRect({ kind: "plot" })!,
        hw = (d.w * m.cam.s) / 2,
        hh = (d.h * m.cam.s) / 2,
        raw = { x: p.x + d.offset.x, y: p.y + d.offset.y },
        over = binned(p);
      if (over !== d.over) {
        d.over = over;
        buzz(over ? 18 : 5);
        if (trash.current) trash.current.dataset.over = over ? "1" : "";
      }
      // Inside the chart, and on the screen: zoomed in, the chart runs past the edges.
      const side = hw * 1.1 + 6;
      d.center = over
        ? { x: st.clientWidth / 2, y: st.clientHeight - 88 }
        : {
            x: clamp(raw.x, Math.max(area.x + hw, side), Math.min(area.x + area.w - hw, st.clientWidth - side)),
            y: clamp(raw.y, Math.max(area.y + hh, hh + 6), Math.min(area.y + area.h - hh, st.clientHeight - hh - 6)),
          };
    } else {
      const dx = (p.x - d.from.x) / m.cam.s,
        dy = (p.y - d.from.y) / m.cam.s,
        s = d.start,
        img = parts().g,
        next = { ...s };
      if (d.type === "title") {
        next.tx = clamp(s.tx + dx, -24, img.W - 90);
        next.ty = clamp(s.ty + dy, -30, img.H - 60);
        if (Math.abs(next.tx) < 6) next.tx = 0;
      } else if (d.type === "foot") {
        next.fx = clamp(s.fx + dx, -24, img.W - 110);
        next.fy = clamp(s.fy + dy, -img.H + 40, 6);
        if (Math.abs(next.fx) < 6) next.fx = 0;
      } else {
        next.px = clamp(s.px + dx, -90, 90);
        next.py = clamp(s.py + dy, -60, 60);
        if (Math.abs(next.px) < 5) next.px = 0;
        if (Math.abs(next.py) < 5) next.py = 0;
      }
      d.now = next;
      showPlace(next);
    }
    paint();
  }
  function endDrag(cancel = false) {
    const m = g.current,
      d = m.drag;
    if (!d) return;
    m.drag = null;
    cancelAnimationFrame(m.edge ?? 0);
    m.edge = 0;
    if (d.type === "name") {
      const was = docRef.current.view.names?.[d.id],
        dot = dotAt(d.id);
      if (!cancel && d.over) nameEdit(d.id, { hidden: true });
      else if (!cancel && dot) {
        const o = parts().g.plot,
          i = toImage(d.center),
          k = zoomOf(docRef.current);
        nameEdit(d.id, {
          ...was,
          hidden: false,
          show: true,
          dx: Math.round(((i.x - o.x) / k - dot.x) * 10) / 10,
          dy: Math.round(((i.y - o.y) / k - dot.y) * 10) / 10,
        });
      }
      setLifted(null);
      buzz(6);
    } else if (cancel) showPlace(docRef.current.place);
    else commit({ ...docRef.current, place: d.now });
    if (trash.current) trash.current.dataset.over = "";
    setDragKind(null);
    paint();
  }
  /** Zoomed in, something held near the edge of the screen pulls the view along. */
  function edgeScroll() {
    const m = g.current,
      st = stage.current;
    if (!st) return;
    const tick = () => {
      if (!m.drag || !m.zoomed) {
        m.edge = 0;
        return;
      }
      const p = m.last,
        e = 34,
        x = p.x < e ? 6 : p.x > st.clientWidth - e ? -6 : 0,
        y = p.y < e + 20 ? 6 : p.y > st.clientHeight - e ? -6 : 0;
      if (x || y) {
        const size = parts().g;
        m.cam.x = clamp(m.cam.x + x, st.clientWidth - size.W * m.cam.s - 60, 60);
        m.cam.y = clamp(m.cam.y + y, st.clientHeight - size.H * m.cam.s - 90, 90);
        if (m.drag.type !== "name") m.drag.from = { x: m.drag.from.x + x, y: m.drag.from.y + y };
        moveDrag(p);
      }
      m.edge = requestAnimationFrame(tick);
    };
    if (!m.edge) m.edge = requestAnimationFrame(tick);
  }
  function begin(t: Target | null, p: XY): boolean {
    if (!t || t.kind === "plot") return false;
    if (t.kind === "name" || t.kind === "dot") startName(t.id, p);
    else startPart(t.kind, p);
    return true;
  }
  function tap() {
    const m = g.current,
      t = m.target,
      now = performance.now(),
      twice = now - m.lastTap < 320;
    m.lastTap = now;
    setSheet(null);
    if (twice && m.zoomed && (!t || t.kind === "plot")) {
      setSelected(null);
      home();
      return;
    }
    if (!t || t.kind === "plot") {
      setSelected(null);
      return;
    }
    if (t.kind === "title" || t.kind === "foot") {
      setSelected(null);
      setSheet(t.kind);
      return;
    }
    if (t.kind === "dot") {
      showName(t.id);
      setSelected({ kind: "name", id: t.id });
      buzz();
      return;
    }
    setSelected(same(selRef.current, t) ? null : t);
    buzz(5);
  }

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    e.preventDefault();
    stage.current!.setPointerCapture(e.pointerId);
    const m = g.current,
      p = point(e);
    m.pointers.set(e.pointerId, p);
    cancelAnimationFrame(m.tween ?? 0);
    if (m.pointers.size === 2) {
      window.clearTimeout(m.timer);
      if (m.drag) endDrag(true);
      const [a, b] = [...m.pointers.values()],
        mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      m.mode = "pinch";
      m.pinch = {
        d: Math.max(20, dist(a, b)),
        mid,
        cam: { ...m.cam },
        ts: hit(mid)?.kind === "title" ? docRef.current.place.ts : undefined,
      };
      return;
    }
    if (m.pointers.size > 2) return;
    Object.assign(m, { mode: "pending", start: p, last: p, target: hit(p) });
    window.clearTimeout(m.timer);
    // A long press picks the whole chart up.
    if (m.target?.kind === "plot")
      m.timer = window.setTimeout(() => {
        if (m.mode === "pending") startPart("plot", m.last);
      }, 380);
  };
  const move = (e: React.PointerEvent) => {
    const m = g.current;
    if (!m.pointers.has(e.pointerId)) return;
    const p = point(e);
    m.pointers.set(e.pointerId, p);
    if (m.mode === "pinch" && m.pinch && m.pointers.size >= 2) {
      const [a, b] = [...m.pointers.values()],
        mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        k = dist(a, b) / m.pinch.d;
      if (m.pinch.ts != null) {
        m.pinchTs = Math.round(clamp(m.pinch.ts * k, 13, 64));
        showPlace({ ...docRef.current.place, ts: m.pinchTs });
        paint();
        return;
      }
      const c = m.pinch.cam,
        s = clamp(c.s * k, m.fit.s * 0.8, m.fit.s * 6);
      m.cam = { s, x: mid.x - ((m.pinch.mid.x - c.x) / c.s) * s, y: mid.y - ((m.pinch.mid.y - c.y) / c.s) * s };
      paint();
      return;
    }
    const delta = { x: p.x - m.last.x, y: p.y - m.last.y };
    m.last = p;
    if (m.mode === "pending" && dist(p, m.start) > SLOP) {
      window.clearTimeout(m.timer);
      if (begin(m.target, m.start)) edgeScroll();
      else m.mode = "pan";
    }
    if (m.mode === "drag") moveDrag(p);
    else if (m.mode === "pan" && (m.zoomed || m.cam.s > m.fit.s * 1.02)) {
      m.cam.x += delta.x;
      m.cam.y += delta.y;
      paint();
    }
  };
  const up = (e: React.PointerEvent) => {
    const m = g.current;
    if (!m.pointers.has(e.pointerId)) return;
    m.pointers.delete(e.pointerId);
    window.clearTimeout(m.timer);
    const cancelled = e.type === "pointercancel";
    if (m.mode === "pinch") {
      if (m.pointers.size) m.mode = "done";
      if (m.pinchTs != null) {
        placeEdit({ ts: m.pinchTs });
        m.pinchTs = undefined;
      } else if (m.cam.s < m.fit.s * 1.05) home();
      else {
        m.zoomed = true;
        setZoomed(true);
      }
      if (!m.pointers.size) m.mode = "idle";
      return;
    }
    if (m.mode === "drag") endDrag(cancelled);
    else if (m.mode === "pending" && !cancelled) tap();
    if (!m.pointers.size) m.mode = "idle";
  };
  useEffect(() => {
    const m = g.current;
    return () => {
      window.clearTimeout(m.timer);
      cancelAnimationFrame(m.tween ?? 0);
      cancelAnimationFrame(m.edge ?? 0);
    };
  }, []);

  const copy = async () => {
    if (!link) return;
    const url = link(state());
    try {
      await copyLink(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      window.history.replaceState(null, "", url);
    }
  };
  const chosen = selected && "id" in selected ? selected.id : undefined;
  /** One row per model: the effort whose name is showing, else its best. */
  const modelRows = () => {
    const rows = new Map<string, { dot: ChartGeometry["dots"][number]; on: boolean }>();
    for (const dot of geom.current?.dots ?? []) {
      const on = !!nameBox(dot.id),
        cur = rows.get(dot.model);
      if (!cur || (on && !cur.on) || (on === cur.on && dot.score > cur.dot.score)) rows.set(dot.model, { dot, on });
    }
    return [...rows.values()].sort((a, b) => Number(b.on) - Number(a.on) || b.dot.score - a.dot.score);
  };
  const size = Math.round(labelScale(view.labelScale) * 100);
  const nameSize = (
    <label className="pe-slider">
      Size
      <input
        type="range"
        aria-label="Name size"
        aria-valuetext={`${size}%`}
        min={75}
        max={175}
        step={5}
        value={size}
        onChange={(e) => set({ labelScale: Number(e.target.value) / 100 }, "scale")}
      />
    </label>
  );
  const toggle = (label: string, on: boolean, patch: (v: boolean) => EditorView) => (
    <label className="pe-check">
      {label}
      <input type="checkbox" checked={on} onChange={(e) => set(patch(e.target.checked))} />
    </label>
  );
  const swatch = (t: { id: string; name: string }) => {
    const p = t.id === "site" ? undefined : themeById(t.id),
      c = p ? paletteFor(p) : site;
    return (
      <button key={t.id} type="button" aria-pressed={doc.theme === t.id} onClick={() => edit({ theme: t.id })}>
        <i style={{ background: c.bg, color: c.ink }}>Aa</i>
        <span>{t.name.replace(/^Priors /, "")}</span>
      </button>
    );
  };
  const body: Record<Sheet, () => ReactNode> = {
    shape: () => (
      <div className="pe-shapes" role="group" aria-label="Image shape">
        {EDITOR_RATIOS.map((r) => (
          <button key={r.id} type="button" aria-pressed={doc.ratio === r.id} onClick={() => shape(r.id)}>
            <i
              style={r.r ? { width: r.r >= 1 ? 30 : 30 * r.r, height: r.r >= 1 ? 30 / r.r : 30 } : undefined}
              data-free={r.r ? undefined : ""}
            />
            {r.label}
          </button>
        ))}
      </div>
    ),
    look: () => (
      <div className="pe-scroll">
        <div className="pe-themes" role="group" aria-label="Theme">
          {[...THEMES, ...(moreThemes ? MORE_THEMES : [])].map(swatch)}
        </div>
        <button type="button" className="pe-wide" onClick={() => setMoreThemes(!moreThemes)}>
          {moreThemes ? "Fewer themes" : "More themes"}
        </button>
      </div>
    ),
    names: () =>
      !scatter ? (
        nameSize
      ) : (
        <>
          <label className="pe-slider">
            Names {Math.round((view.nameFraction ?? view.density) * 100)}%
            <input
              type="range"
              aria-label="Names shown"
              min={0}
              max={1}
              step={0.01}
              value={view.nameFraction ?? view.density}
              onChange={(e) => set({ nameFraction: Number(e.target.value) }, "density")}
            />
          </label>
          {nameSize}
          <ul className="pe-scroll pe-models">
            {modelRows().map(({ dot, on }) => (
              <li key={dot.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => (on ? nameEdit(dot.id, { hidden: true }) : showName(dot.id))}
                >
                  <i style={{ background: dot.color }} />
                  <b>{dot.name}</b>
                  {on ? <IconEye size={20} aria-hidden="true" /> : <IconEyeOff size={20} aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
          {!split && doc.view.names && (
            <button type="button" className="pe-wide" onClick={() => set({ names: undefined })}>
              <IconWand size={18} aria-hidden="true" />
              Place all automatically
            </button>
          )}
        </>
      ),
    chart: () => (
      <>
        {showScale && (
          <div className="pe-seg" role="group" aria-label="Scale">
            {(["log", "linear"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={(view.scale ?? defaultScale) === s}
                onClick={() => set({ scale: s })}
              >
                {s === "log" ? "Log" : "Linear"}
              </button>
            ))}
          </div>
        )}
        {canSplit && toggle("Split by lab", split, (v) => ({ split: v }))}
        {toggle("Pareto frontier", !!view.frontier, (v) => ({ frontier: v }))}
        {toggle("Effort lines", !!view.links, (v) => ({ links: v }))}
        {!split && toggle("Guide lines", view.guides !== false, (v) => ({ guides: v }))}
      </>
    ),
    title: () => (
      <>
        <input
          className="pe-text"
          aria-label="Title"
          value={doc.title}
          placeholder={name}
          maxLength={120}
          enterKeyHint="done"
          onChange={(e) => relay({ title: e.target.value }, "title")}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
              setSheet(null);
            }
          }}
        />
        <label className="pe-slider">
          Size
          <input
            type="range"
            aria-label="Title size"
            min={13}
            max={48}
            value={doc.place.ts}
            onChange={(e) => placeEdit({ ts: Number(e.target.value) }, "ts")}
          />
        </label>
      </>
    ),
    foot: () => (
      <label className="pe-slider">
        Size
        <input
          type="range"
          aria-label="Footer size"
          min={8}
          max={24}
          value={doc.place.fs}
          onChange={(e) => placeEdit({ fs: Number(e.target.value) }, "fs")}
        />
      </label>
    ),
  };
  const tool = (id: Sheet, label: string, icon: ReactNode) => (
    <button
      type="button"
      onClick={() => {
        setSelected(null);
        setSheet(id);
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <dialog
      ref={dialog}
      className="xe pe"
      aria-label={`Edit ${name} screenshot`}
      onClose={onClose}
      onCancel={(e) => {
        if (sheet || selected) {
          e.preventDefault();
          setSheet(null);
          setSelected(null);
        }
      }}
    >
      <ChartPaletteContext.Provider value={pal}>
        <header className="pe-bar">
          <button type="button" onClick={onClose} aria-label="Close editor">
            <IconX size={22} aria-hidden="true" />
          </button>
          <button type="button" onClick={undo} disabled={!hist.past.length} aria-label="Undo">
            <IconArrowBackUp size={22} aria-hidden="true" />
          </button>
          <button type="button" onClick={redo} disabled={!hist.future.length} aria-label="Redo">
            <IconArrowForwardUp size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              commit(start);
              setSelected(null);
              setSheet(null);
              home();
            }}
            aria-label="Start over"
          >
            <IconRestore size={21} aria-hidden="true" />
          </button>
          <span />
          {link && (
            <button type="button" onClick={copy} aria-label={copied ? "Link copied" : "Copy link"}>
              {copied ? <IconCheck size={21} aria-hidden="true" /> : <IconLink size={21} aria-hidden="true" />}
            </button>
          )}
          <div className="pe-share">
            <ChartShare name={name} title={heading} frame trim={false} place={cleanPlace(doc.place)} getSvg={getSvg} />
          </div>
        </header>
        <div
          ref={stage}
          className="pe-stage"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div ref={world} className="pe-world">
            <div className="pe-card" style={{ width: geo0.W, height: geo0.H, background: pal.bg, color: pal.ink }}>
              <div
                ref={plotEl}
                className="pe-plot"
                data-testid="xe-box"
                style={{ left: geo0.plot.x, top: geo0.plot.y, width: plotW, height: plotH }}
              >
                <ZoomedPlot
                  plot={plot}
                  view={view}
                  width={plotW}
                  height={plotH}
                  zoom={zoomOf(doc)}
                  chartRef={chartRef}
                  svgRef={provided}
                  onGeometry={onGeometry}
                />
              </div>
              <div
                ref={titleEl}
                className="pe-title"
                style={{
                  left: geo0.title.x,
                  top: geo0.title.y - geo0.title.size * TITLE_RISE,
                  fontSize: geo0.title.size,
                  lineHeight: `${geo0.title.size * TITLE_LINE}px`,
                }}
              >
                {heading.split("\n").map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
              <div
                ref={footEl}
                className="pe-foot"
                style={{
                  left: geo0.foot.x,
                  top: geo0.H - 16 + doc.place.fy - geo0.foot.size * FOOT_RISE,
                  fontSize: geo0.foot.size,
                  lineHeight: `${geo0.foot.size * FOOT_LINE}px`,
                  color: pal.grey,
                }}
              >
                mypriors.com
              </div>
            </div>
          </div>
          <svg className="pe-over" aria-hidden="true">
            <line ref={lead} style={{ display: "none" }} />
            <circle ref={ring} r={9} style={{ display: "none" }} />
          </svg>
          <div ref={sel} className="pe-sel" hidden />
          <div ref={ghost} className="pe-ghost" hidden style={{ color: pal.ink, background: pal.bg }} />
          {chosen && !dragKind && (
            <div ref={pop} className="pe-pop" data-ui>
              <button type="button" onClick={() => grow(chosen, 1 / 1.14)}>
                <IconMinus size={20} aria-hidden="true" />
                <span>Smaller</span>
              </button>
              <button type="button" onClick={() => grow(chosen, 1.14)}>
                <IconPlus size={20} aria-hidden="true" />
                <span>Bigger</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  buzz();
                  nameEdit(chosen, null);
                }}
              >
                <IconWand size={20} aria-hidden="true" />
                <span>Auto</span>
              </button>
              <button type="button" onClick={() => hide(chosen)}>
                <IconEyeOff size={20} aria-hidden="true" />
                <span>Hide</span>
              </button>
            </div>
          )}
          {scatter && (
            <div ref={trash} className="pe-trash" data-on={dragKind === "name" ? "1" : ""}>
              <IconTrash size={22} aria-hidden="true" />
            </div>
          )}
          {zoomed && !dragKind && (
            <button
              type="button"
              className="pe-done"
              data-ui
              onClick={() => {
                setSelected(null);
                home();
              }}
            >
              <IconZoomOut size={19} aria-hidden="true" />
              Whole image
            </button>
          )}
        </div>
        <nav className="pe-tools" aria-label="Image settings">
          {tool("shape", "Shape", <IconAspectRatio size={22} aria-hidden="true" />)}
          {tool("look", "Theme", <IconPalette size={22} aria-hidden="true" />)}
          {controls !== "picture" &&
            tool("names", scatter ? "Names" : "Text", <IconTags size={22} aria-hidden="true" />)}
          {scatter && tool("chart", "Chart", <IconChartDots size={22} aria-hidden="true" />)}
          {tool("title", "Title", <IconTypography size={22} aria-hidden="true" />)}
        </nav>
        {sheet && (
          <div
            className="pe-sheet"
            data-ui
            role="group"
            aria-label={sheet === "names" && !scatter ? "Text" : SHEETS[sheet]}
          >
            <div className="pe-sheet-head">
              <b>{sheet === "names" && !scatter ? "Text" : SHEETS[sheet]}</b>
              <button type="button" aria-label="Done" onClick={() => setSheet(null)}>
                <IconCheck size={21} aria-hidden="true" />
              </button>
            </div>
            {body[sheet]()}
          </div>
        )}
      </ChartPaletteContext.Provider>
    </dialog>
  );
}
