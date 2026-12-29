"use client";
/* eslint-disable react-hooks/refs -- pointer gestures read one mutable object while the picture redraws. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ECharts } from "echarts";
import {
  IconAdjustmentsHorizontal,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconAspectRatio,
  IconCheck,
  IconChevronUp,
  IconCopy,
  IconDownload,
  IconHighlight,
  IconLayoutRows,
  IconLink,
  IconListNumbers,
  IconMinus,
  IconPlus,
  IconRestore,
  IconStar,
  IconStarOff,
  IconTags,
  IconTrash,
  IconWand,
  IconX,
} from "@tabler/icons-react";
import { LIBRARY_CHOICES, PAGE_PRESETS, THEME_CHOICES, themeById } from "@/lib/page-presets";
import {
  EDITOR_MAX,
  EDITOR_RATIOS,
  TEXT_RANGE,
  designSize,
  isTall,
  plotZoom,
  splitShown,
  type EditorState,
  type EditorView,
} from "@/lib/export-editor";
import { PLACE_DEFAULT, cleanPlace } from "@/lib/canvas-editor";
import { copyLink } from "@/lib/short-link";
import { track } from "@/lib/analytics";
import { ChartPaletteContext, paletteFor, useChartPalette } from "./echarts";
import { fileStem, framedSvg, renderPng, renderSvg, saveBlob, type ShareSource } from "./chart-share";
import { FRAME_H, FRAME_W, TITLE_PITCH, placeGeometry, type ImagePlace } from "./export-frame";
import { labelScale } from "./label-size";
import { SERIF, fontsOf, posterSvg, type Layout } from "./poster";
import { measure, useLogos } from "./poster-parts";
import { scaledLayout } from "./scaled-layout";
import { ZoomedPlot } from "./zoomed-plot";
import type { LabelPlace, ScatterView } from "./scatter-option";
import type { ChartGeometry } from "./scatter/use-guides";
import type { EditorProps } from "./ExportEditor";
import "./dock-editor.css";

type Board = { top: number; layout: Layout; logos: boolean; spot: string[]; gone: string[] };
type Doc = {
  w: number;
  h: number;
  ratio: string;
  theme: string;
  title: string;
  view: EditorView;
  place: ImagePlace;
  board: Board;
};
type History = { past: Doc[]; now: Doc; future: Doc[] };
type Sel = { kind: "row" | "name"; id: string } | null;
type Gesture =
  | { type: "press"; x: number; y: number; target: Sel | { kind: "title" } | { kind: "dot"; id: string } | null }
  | { type: "title"; x: number; y: number; from: { x: number; y: number } }
  | { type: "name"; id: string; dx: number; dy: number; text: string }
  | { type: "size"; x: number; y: number; w: number; h: number };

const MAIN = [
  { id: "site", name: "Page" },
  ...[...THEME_CHOICES, PAGE_PRESETS.find((p) => p.id === "night")!].map((p) => ({ id: p.id, name: p.name })),
];
const MORE = LIBRARY_CHOICES.map((p) => ({ id: p.id, name: p.name }));
const COUNTS = [5, 10, 15, 20, 25],
  LAYOUTS: { id: Layout; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "rows", label: "Rows" },
    { id: "stacked", label: "Stacked" },
    { id: "columns", label: "Columns" },
  ];
const FREE_MIN = { w: 420, h: 360 },
  BOARD: Board = { top: 10, layout: "auto", logos: true, spot: [], gone: [] };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The picture is laid out by measuring text, so it is drawn again once its fonts have arrived. */
function useFontsReady() {
  const [ready, setReady] = useState(0);
  useEffect(() => {
    let off = false;
    Promise.all(
      ["400 30px Newsreader", "500 16px Inter", "700 16px Inter", "400 14px 'JetBrains Mono'"].map((f) =>
        document.fonts.load(f).catch(() => []),
      ),
    )
      .then(() => document.fonts.ready)
      .then(() => {
        if (!off) setReady((n) => n + 1);
      });
    return () => {
      off = true;
    };
  }, []);
  return ready;
}
/**
 * The screenshot editor on a computer: the picture takes the window and one bar floats under it. Click the title to rewrite it,
 * a model to highlight or remove it; drag any name on a scatter; pull the corner for a free shape. The chart's own controls
 * (star, left out, settings with its model list) sit in the bar and work as they do on the page.
 */
/** A menu is centered over its button; near the window's edge it slides in until the whole of it shows. */
const keepOnScreen = (el: HTMLElement | null) => {
  if (!el) return;
  // Measured from where it would sit unmoved, so running twice (React's development check) gives the same place.
  el.style.marginLeft = "";
  const r = el.getBoundingClientRect(),
    edge = 8,
    shift = r.left < edge ? edge - r.left : Math.min(0, window.innerWidth - edge - r.right);
  if (shift) el.style.marginLeft = `${Math.ceil(shift)}px`;
};

export default function DockEditor({
  name,
  initial,
  base,
  showScale,
  onClose,
  link,
  plot,
  defaultScale = "linear",
  controls = "scatter",
  board: boardData,
  marks,
  tools,
  splittable,
  report,
}: EditorProps & { report: (state: EditorState) => void }) {
  const scatter = controls === "scatter";
  const [start] = useState<Doc>(() => {
    // Scatter plots open at the page dimensions. Other fresh posters start in portrait.
    const board = boardData?.layout ? { ...BOARD, layout: boardData.layout } : BOARD;
    if (!scatter && initial.heading === undefined)
      return {
        ...designSize("4:5")!,
        ratio: "4:5",
        theme: initial.theme ?? "site",
        title: "",
        view: { ...initial.view, text: 1 },
        place: {},
        board,
      };
    return {
      w: initial.w,
      h: initial.h,
      ratio: initial.ratio ?? "free",
      theme: initial.theme ?? "site",
      title: initial.title ?? "",
      view: initial.view ?? {},
      place: initial.place ?? {},
      board,
    };
  });
  const [hist, setHist] = useState<History>({ past: [], now: start, future: [] }),
    merged = useRef({ key: "", at: 0 });
  /** One undo step per gesture; a run of the same kind of change (typing, a slider) stays one step. */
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
  const undo = useCallback(() => {
    merged.current.key = "";
    setHist((h) =>
      h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] } : h,
    );
  }, []);
  const redo = useCallback(() => {
    merged.current.key = "";
    setHist((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h));
  }, []);

  const [draft, setDraft] = useState<Doc | null>(null),
    doc = draft ?? hist.now,
    fonts = useFontsReady();
  const site = useChartPalette(),
    preset = doc.theme === "site" ? undefined : themeById(doc.theme),
    pal = preset ? paletteFor(preset) : site;
  const text = doc.view.text,
    raw = doc.title.trim() || name;
  const layout = useMemo(
    () => (text != null ? scaledLayout(doc.w, doc.h, text, raw, (line, size) => measure(line, size, SERIF)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.w, doc.h, text, raw, fonts],
  );
  const place: ImagePlace = layout
    ? { ...layout.place, tx: doc.place.tx, ty: doc.place.ty, fx: doc.place.fx, fy: doc.place.fy }
    : doc.place;
  const heading = layout?.heading ?? raw,
    lines = heading.split("\n");
  const plotW = doc.w + (place.pw ?? 0),
    plotH = doc.h + (place.ph ?? 0),
    geo = placeGeometry(plotW, plotH, place),
    W = geo.W,
    H = geo.H;
  const zoom = !boardData && text != null ? plotZoom(doc.w, doc.h, text) : (doc.view.pageText ?? 1);
  const canSplit = !!splittable && isTall(doc.w, doc.h),
    split = splitShown({
      splittable,
      picked: doc.view.split,
      w: doc.w,
      h: doc.h,
      linked: initial.heading === undefined ? undefined : start,
    });

  const logos = useLogos(boardData?.rows);
  const rows = useMemo(
    () => (boardData?.rows ?? []).filter((r) => !doc.board.gone.includes(r.id)).slice(0, doc.board.top),
    [boardData?.rows, doc.board.gone, doc.board.top],
  );
  const [editing, setEditing] = useState(false);
  const poster = boardData
    ? posterSvg(rows, {
        W,
        H,
        title: raw,
        hideTitle: editing,
        text: text ?? 1,
        layout: doc.board.layout,
        logos: doc.board.logos ? logos : undefined,
        spot: doc.board.spot,
        heads: boardData.heads,
        note: boardData.note,
        pal,
        measure,
      })
    : undefined;

  // The chart redraws only when something it draws changes.
  const [lifted, setLifted] = useState<string | null>(null);
  const names = lifted
    ? { ...doc.view.names, [lifted]: { ...doc.view.names?.[lifted], hidden: true } }
    : doc.view.names;
  const viewKey = JSON.stringify({ ...doc.view, names, split });
  const view = useMemo(() => {
    const out: ScatterView = { ...base, still: true };
    for (const [k, v] of Object.entries(JSON.parse(viewKey) as EditorView))
      if (v !== undefined) (out as unknown as Record<string, unknown>)[k] = v;
    return out;
  }, [base, viewKey]);

  const state = (): EditorState => ({
    w: doc.w,
    h: doc.h,
    ratio: doc.ratio,
    theme: doc.theme === "site" ? undefined : doc.theme,
    title: doc.title.trim() || undefined,
    heading,
    place: cleanPlace({ ...PLACE_DEFAULT, ...place }),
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
      text,
      pageText: doc.view.pageText,
    },
  });
  useEffect(() => {
    if (!draft) report(state());
  });

  const dialog = useRef<HTMLDialogElement>(null),
    box = useRef<HTMLDivElement>(null),
    card = useRef<HTMLDivElement>(null),
    ghost = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null),
    provided = useRef<(() => string | undefined) | null>(null),
    geom = useRef<ChartGeometry | null>(null),
    [drawn, setDrawn] = useState(0);
  const [room, setRoom] = useState({ w: 0, h: 0 }),
    [frozen, setFrozen] = useState<number | null>(null),
    [sel, setSel] = useState<Sel>(null),
    [hover, setHover] = useState(""),
    [popAt, setPopAt] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const [menu, setMenu] = useState(""),
    [moreThemes, setMoreThemes] = useState(() => MORE.some((t) => t.id === start.theme)),
    [said, setSaid] = useState("");
  const gesture = useRef<Gesture | null>(null),
    chartPanel = useRef(false);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    box.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    read();
    return () => ro.disconnect();
  }, []);

  const PAD = { t: 60, r: 48, b: 108, l: 48 };
  const fit = Math.max(0.05, Math.min(2, (room.w - PAD.l - PAD.r) / W, (room.h - PAD.t - PAD.b) / H)),
    s = frozen ?? fit;
  const left = PAD.l + (room.w - PAD.l - PAD.r - W * s) / 2,
    top = PAD.t + (room.h - PAD.t - PAD.b - H * s) / 2;

  // A new chart for each settled size, text size and theme: a resized one can leave a name where the last layout put it.
  const fresh = `${hist.now.w}x${hist.now.h}/${hist.now.view.text ?? hist.now.view.pageText}/${hist.now.theme}/${split}`;
  const onGeometry = useCallback((g: ChartGeometry) => {
    geom.current = g;
    setDrawn((n) => n + 1);
  }, []);
  // Not memoized: the chart behind may change what it draws (its settings are in the bar), and the plot redraws only when its own inputs do.
  const picture = boardData ? null : (
    <ZoomedPlot
      key={fresh}
      plot={plot}
      view={view}
      width={plotW}
      height={plotH}
      zoom={zoom}
      chartRef={chartRef}
      svgRef={provided}
      onGeometry={onGeometry}
    />
  );

  // ---- exports ----
  const source = (): ShareSource =>
    boardData
      ? { name, getSvg: () => poster, trim: false }
      : {
          name,
          title: heading,
          frame: true,
          trim: false,
          place: cleanPlace({ ...PLACE_DEFAULT, ...place }),
          getSvg: () => provided.current?.(),
        };
  const say = (what: string) => {
    setSaid(what);
    window.setTimeout(() => setSaid((s) => (s === what ? "" : s)), 1800);
  };
  const png = async () => {
    await document.fonts.ready;
    const svg = framedSvg(source(), pal);
    if (!svg) throw new Error("The chart is still loading.");
    return renderPng(svg, pal.bg);
  };
  const copyImage = () => {
    track("chart_exported", { chart: name, format: "copy" });
    const blob = png();
    const fallback = () =>
      blob.then(
        (b) => {
          saveBlob(b, name, "png");
          say("saved");
        },
        () => say("failed"),
      );
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return void fallback();
    navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(() => say("copied"), fallback);
  };
  const download = (format: "png" | "svg") => {
    track("chart_exported", { chart: name, format });
    setMenu("");
    (format === "png" ? png() : renderSvg(source(), pal)).then(
      (b) => {
        saveBlob(b, name, format);
        say("saved");
      },
      () => say("failed"),
    );
  };
  const copyTheLink = async () => {
    if (!link) return;
    const url = link(state());
    try {
      await copyLink(url);
      say("linked");
    } catch {
      window.history.replaceState(null, "", url);
    }
  };

  // ---- edits ----
  const edit = (patch: Partial<Doc>, merge?: string) => commit({ ...hist.now, ...patch }, merge);
  const set = (patch: EditorView, merge?: string) => edit({ view: { ...hist.now.view, ...patch } }, merge);
  const setBoard = (patch: Partial<Board>) => edit({ board: { ...hist.now.board, ...patch } });
  /** A shape or text size picks the scaled layout; a picture from an older link keeps its own until then. */
  const scaled = (d: Doc, patch: Partial<Doc>): Doc => ({
    ...d,
    ...patch,
    view: {
      ...d.view,
      ...patch.view,
      pageText: undefined,
      text: patch.view?.text ?? d.view.text ?? d.view.pageText ?? 1,
    },
    place: { tx: d.place.tx, ty: d.place.ty, fx: d.place.fx, fy: d.place.fy },
  });
  const shape = (id: string) => {
    if (id === "free" && scatter && start.ratio === "free") {
      // Return to the page dimensions without losing edits to names, title or theme.
      commit({
        ...hist.now,
        ratio: id,
        w: start.w,
        h: start.h,
        place: { ...start.place, tx: hist.now.place.tx, ty: hist.now.place.ty },
        view: { ...hist.now.view, text: start.view.text, pageText: start.view.pageText, split: start.view.split },
      });
    } else commit(scaled(hist.now, { ratio: id, ...designSize(id) }));
  };
  const sized = (t: number) => {
    const size = Math.round(clamp(t, TEXT_RANGE.min, TEXT_RANGE.max) * 100) / 100;
    if (scatter && hist.now.view.text == null) {
      // A 10% step on the page plot must not first rescale it to a poster.
      const ts = (start.place.ts ?? PLACE_DEFAULT.ts) / (start.view.pageText ?? 1);
      const fs = (start.place.fs ?? PLACE_DEFAULT.fs) / (start.view.pageText ?? 1);
      edit(
        {
          view: { ...hist.now.view, pageText: size },
          place: { ...hist.now.place, ts: ts * size, fs: Math.max(8, fs * size) },
        },
        "text",
      );
    } else commit(scaled(hist.now, { view: { text: size } }), "text");
  };
  const nameEdit = (id: string, patch: LabelPlace | null, merge?: string) => {
    const next = { ...hist.now.view.names };
    if (patch) next[id] = { ...next[id], ...patch };
    else delete next[id];
    set({ names: Object.keys(next).length ? next : undefined }, merge);
  };

  const textOf = (id: string) => geom.current?.dots.find((d) => d.id === id)?.name ?? "";
  const origin = () => box.current!.getBoundingClientRect();
  /** A spot in the chart's own pixels, in the stage's. */
  const onStage = (p: { x: number; y: number }) => ({
    x: left + (geo.plot.x + p.x * zoom) * s,
    y: top + (geo.plot.y + p.y * zoom) * s,
  });
  const dotAt = (id: string) => {
    const d = geom.current?.dots.find((q) => q.id === id);
    return d ? onStage(d) : undefined;
  };
  /** Names as the chart drew them, in the stage's pixels. */
  function nameRects() {
    const b = origin(),
      out: { id: string; x: number; y: number; w: number; h: number }[] = [],
      byText = new Map<string, string[]>(),
      placed = new Map((geom.current?.labels ?? []).map((l) => [l.id, l]));
    for (const d of geom.current?.dots ?? []) byText.set(d.name, [...(byText.get(d.name) ?? []), d.id]);
    for (const el of card.current?.querySelectorAll<SVGTextElement>(".dk-plot svg text") ?? []) {
      const ids = byText.get(el.textContent?.trim() ?? ""),
        r = el.getBoundingClientRect();
      if (!ids || !r.width) continue;
      const x = r.left - b.left,
        y = r.top - b.top;
      // Several efforts of a model share its name: the layout says which one this spot belongs to, else the nearest dot does.
      const far = (id: string) => {
        const l = placed.get(id);
        if (l) {
          const p = onStage(l);
          return Math.hypot(p.x - (l.align === "left" ? x : x + r.width), p.y - (y + r.height / 2));
        }
        const d = dotAt(id);
        return d ? 1000 + Math.hypot(d.x - (x + r.width / 2), d.y - (y + r.height / 2)) : 1e9;
      };
      out.push({ id: ids.reduce((best, id) => (far(id) < far(best) ? id : best)), x, y, w: r.width, h: r.height });
    }
    return out;
  }
  function targetAt(e: React.PointerEvent): Extract<Gesture, { type: "press" }>["target"] {
    const el = e.target as Element,
      b = origin(),
      p = { x: e.clientX - b.left, y: e.clientY - b.top };
    if (el.closest("[data-part=title]")) return { kind: "title" };
    if (boardData) {
      const row = el.closest("[data-row]")?.getAttribute("data-row");
      return row ? { kind: "row", id: row } : null;
    }
    const hit = nameRects().find(
      (r) => p.x >= r.x - 4 && p.x <= r.x + r.w + 4 && p.y >= r.y - 3 && p.y <= r.y + r.h + 3,
    );
    if (hit) return { kind: "name", id: hit.id };
    let near: { id: string; d: number } | undefined;
    for (const d of geom.current?.dots ?? []) {
      const at = onStage(d),
        dist = Math.hypot(at.x - p.x, at.y - p.y);
      if (dist < 11 && (!near || dist < near.d)) near = { id: d.id, d: dist };
    }
    return near ? { kind: "dot", id: near.id } : null;
  }
  const down = (e: React.PointerEvent) => {
    if (e.button || (e.target as Element).closest("[data-ui]")) return;
    setMenu("");
    const handle = (e.target as Element).closest("[data-corner]");
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    box.current?.focus({ preventScroll: true });
    if (handle) {
      gesture.current = { type: "size", x: e.clientX, y: e.clientY, w: W, h: H };
      setFrozen(s);
      setSel(null);
      return;
    }
    gesture.current = { type: "press", x: e.clientX, y: e.clientY, target: targetAt(e) };
  };
  const move = (e: React.PointerEvent) => {
    let g = gesture.current;
    if (!g) {
      if ((e.target as Element).closest("[data-ui]")) return;
      const t = targetAt(e);
      setHover(t ? t.kind : "");
      return;
    }
    if (g.type === "press") {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
      // The leaderboard fills its picture, so only the scatter has room to move its title into.
      if (g.target?.kind === "title" && !boardData) {
        g = gesture.current = { type: "title", x: g.x, y: g.y, from: { x: place.tx ?? 0, y: place.ty ?? 0 } };
        setSel(null);
      } else if (g.target?.kind === "name" || g.target?.kind === "dot") {
        const id = g.target.id,
          b = origin(),
          r = nameRects().find((q) => q.id === id),
          at = dotAt(id);
        if (!at) return;
        g = gesture.current = {
          type: "name",
          id,
          text: textOf(id),
          dx: r ? r.x + r.w / 2 - (g.x - b.left) : at.x - (g.x - b.left),
          dy: r ? r.y + r.h / 2 - (g.y - b.top) : at.y - (g.y - b.top),
        };
        setLifted(id);
        setSel(null);
      } else return;
    }
    if (g.type === "title") {
      const wide = Math.max(...lines.map((l) => measure(l, geo.title.size, SERIF)));
      const x = clamp(g.from.x + (e.clientX - g.x) / s, -24, Math.max(-24, W - 40 - wide)),
        y = clamp(g.from.y + (e.clientY - g.y) / s, -24, H - 100);
      setDraft({
        ...hist.now,
        place: { ...hist.now.place, tx: Math.abs(x) < 7 ? 0 : Math.round(x), ty: Math.abs(y) < 7 ? 0 : Math.round(y) },
      });
    } else if (g.type === "size") {
      const iw = Math.round(clamp(g.w + ((e.clientX - g.x) * 2) / s, FREE_MIN.w, EDITOR_MAX)),
        ih = Math.round(clamp(g.h + ((e.clientY - g.y) * 2) / s, FREE_MIN.h, EDITOR_MAX));
      setDraft(scaled(hist.now, { ratio: "free", w: iw - FRAME_W, h: ih - FRAME_H }));
    } else if (g.type === "name") {
      const b = origin(),
        gh = ghost.current;
      if (gh) {
        gh.hidden = false;
        gh.textContent = g.text;
        gh.style.transform = `translate(${e.clientX - b.left + g.dx}px,${e.clientY - b.top + g.dy}px) translate(-50%,-50%)`;
      }
    }
  };
  const up = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.type === "title" || g.type === "size") {
      if (draft && e.type !== "pointercancel") commit(draft);
      setDraft(null);
      setFrozen(null);
    } else if (g.type === "name") {
      const b = origin(),
        at = dotAt(g.id),
        x = e.clientX - b.left + g.dx,
        y = e.clientY - b.top + g.dy;
      if (ghost.current) ghost.current.hidden = true;
      if (at && e.type !== "pointercancel")
        nameEdit(g.id, {
          hidden: false,
          show: true,
          dx: Math.round(((x - at.x) / s / zoom) * 10) / 10,
          dy: Math.round(((y - at.y) / s / zoom) * 10) / 10,
        });
      setLifted(null);
    } else if (e.type !== "pointercancel") {
      const t = g.target;
      if (t?.kind === "title") {
        setEditing(true);
        setSel(null);
      } else if (t?.kind === "dot") {
        nameEdit(t.id, { show: true, hidden: false });
        setSel({ kind: "name", id: t.id });
      } else setSel(t && sel?.id !== t.id ? t : null);
    }
  };

  // The little menu follows what it belongs to after every redraw.
  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (!sel || !box.current) return setPopAt(null);
      const b = origin();
      const r =
        sel.kind === "row"
          ? card.current?.querySelector(`[data-row="${CSS.escape(sel.id)}"]`)?.getBoundingClientRect()
          : (() => {
              const n = nameRects().find((q) => q.id === sel.id);
              return n ? new DOMRect(n.x + b.left, n.y + b.top, n.w, n.h) : undefined;
            })();
      if (!r) return setPopAt(null);
      const below = r.top - b.top < 70;
      setPopAt({
        x: clamp(r.left - b.left + r.width / 2, 200, Math.max(200, b.width - 200)),
        y: below ? r.bottom - b.top + 8 : r.top - b.top - 8,
        below,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [sel, poster, drawn, s, room]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sel && !menu) return;
    const away = (e: Event) => {
      const t = e.target as Element;
      if (sel && !t.closest?.(".dk-sel-pop, .dk-stage")) setSel(null);
      if (menu && !t.closest?.(".dk-menu")) setMenu("");
    };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [sel, menu]);
  const onKey = (e: React.KeyboardEvent) => {
    const typing = (e.target as HTMLElement).matches(
        "input[type=text],input[type=search],input:not([type]),textarea,select",
      ),
      k = e.key.toLowerCase();
    if (typing || !(e.metaKey || e.ctrlKey)) return;
    if (k === "z") {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) redo();
      else undo();
    } else if (k === "c" && !window.getSelection()?.toString()) {
      e.preventDefault();
      copyImage();
    }
  };

  const chosen = sel?.kind === "name" ? sel.id : undefined,
    size = doc.view.names?.[chosen ?? ""]?.size ?? 1,
    starred = !!chosen && !!marks?.highlighted?.(chosen);
  const pop = sel && popAt && (
    <div
      className="dk-pop dk-sel-pop"
      data-ui
      role="toolbar"
      aria-label={sel.kind === "row" ? "Model" : textOf(sel.id)}
      style={{ left: popAt.x, top: popAt.y, transform: `translate(-50%,${popAt.below ? "0" : "-100%"})` }}
    >
      {sel.kind === "row" ? (
        <>
          <button
            type="button"
            onClick={() => {
              setBoard({
                spot: doc.board.spot.includes(sel.id)
                  ? doc.board.spot.filter((x) => x !== sel.id)
                  : [...doc.board.spot, sel.id],
              });
              setSel(null);
            }}
          >
            <IconHighlight size={16} aria-hidden="true" />
            {doc.board.spot.includes(sel.id) ? "Unhighlight" : "Highlight"}
          </button>
          <button
            type="button"
            onClick={() => {
              setBoard({ gone: [...doc.board.gone, sel.id], spot: doc.board.spot.filter((x) => x !== sel.id) });
              setSel(null);
            }}
          >
            <IconTrash size={16} aria-hidden="true" />
            Remove
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            aria-label="Smaller name"
            title="Smaller name"
            onClick={() =>
              nameEdit(
                sel.id,
                { size: Math.round(clamp(size / 1.15, 0.7, 2.6) * 100) / 100, show: true },
                `size-${sel.id}`,
              )
            }
          >
            <IconMinus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Bigger name"
            title="Bigger name"
            onClick={() =>
              nameEdit(
                sel.id,
                { size: Math.round(clamp(size * 1.15, 0.7, 2.6) * 100) / 100, show: true },
                `size-${sel.id}`,
              )
            }
          >
            <IconPlus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Place this name automatically"
            onClick={() => {
              nameEdit(sel.id, null);
              setSel(null);
            }}
          >
            <IconWand size={16} aria-hidden="true" />
            Auto
          </button>
          <button
            type="button"
            onClick={() => {
              nameEdit(sel.id, { hidden: true });
              setSel(null);
            }}
          >
            <IconTags size={16} aria-hidden="true" />
            Hide name
          </button>
          {marks && (
            <>
              <span className="dk-rule" />
              {marks.highlight && (
                <button
                  type="button"
                  onClick={() => {
                    marks.highlight!(sel.id);
                    setSel(null);
                  }}
                >
                  {starred ? <IconStarOff size={16} aria-hidden="true" /> : <IconStar size={16} aria-hidden="true" />}
                  {starred ? "Unstar" : "Star"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  marks.hide(sel.id, false);
                  setSel(null);
                }}
              >
                <IconMinus size={16} aria-hidden="true" />
                Remove effort
              </button>
              <button
                type="button"
                onClick={() => {
                  marks.hide(sel.id, true);
                  setSel(null);
                }}
              >
                <IconTrash size={16} aria-hidden="true" />
                Remove model
              </button>
            </>
          )}
        </>
      )}
    </div>
  );

  const swatch = (t: { id: string; name: string }) => {
    const p = t.id === "site" ? undefined : themeById(t.id),
      c = p ? paletteFor(p) : site;
    return (
      <button
        key={t.id}
        type="button"
        aria-pressed={doc.theme === t.id}
        title={t.name}
        onClick={() => edit({ theme: t.id })}
      >
        <i style={{ background: c.bg, color: c.ink }}>
          <b style={{ background: c.labColors?.anthropic ?? c.ink2 }} />
          <b style={{ background: c.labColors?.openai ?? c.ink }} />
          <b style={{ background: c.labColors?.google ?? c.grey }} />
        </i>
        <span>{t.name.replace(/^Priors /, "")}</span>
      </button>
    );
  };
  const Menu = (id: string, icon: ReactNode, label: string, value: ReactNode, body: ReactNode, wide?: boolean) => (
    <div className="dk-menu">
      <button
        type="button"
        aria-expanded={menu === id}
        aria-label={label}
        title={label}
        onClick={() => {
          setSel(null);
          setMenu(menu === id ? "" : id);
        }}
      >
        {icon}
        <span>{value}</span>
        <IconChevronUp size={13} aria-hidden="true" className="dk-chev" />
      </button>
      {menu === id && (
        <div
          ref={keepOnScreen}
          className="dk-pop dk-menu-pop"
          data-wide={wide ? "" : undefined}
          role="group"
          aria-label={label}
        >
          {body}
        </div>
      )}
    </div>
  );
  const check = (label: string, on: boolean, change: (v: boolean) => void) => (
    <label className="dk-check">
      <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
      {label}
    </label>
  );
  const range = (label: string, value: number, min: number, max: number, step: number, change: (v: number) => void) => (
    <label className="dk-range">
      <span>
        {label}
        <output>{Math.round(value * 100)}%</output>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
  const current = EDITOR_RATIOS.find((r) => r.id === doc.ratio),
    t = text ?? doc.view.pageText ?? 1;

  return (
    <dialog
      ref={dialog}
      className="xe dk"
      aria-label={`Edit ${name} screenshot`}
      onClose={onClose}
      onKeyDown={onKey}
      // Escape closes one thing at a time: a chart control's open panel closes itself, so the editor stays.
      onKeyDownCapture={(e) => {
        if (e.key !== "Escape") return;
        chartPanel.current = !!dialog.current?.querySelector(".dk-models details[open], .star-panel");
        // A browser may make a repeated dialog cancel non-cancelable. Consume menu Escape before that.
        if (menu && !chartPanel.current) {
          e.preventDefault();
          e.stopPropagation();
          setMenu("");
          box.current?.focus();
        }
      }}
      onCancel={(e) => {
        if (chartPanel.current) {
          e.preventDefault();
          chartPanel.current = false;
        } else if (editing || sel || menu) {
          e.preventDefault();
          setEditing(false);
          setSel(null);
          setMenu("");
          box.current?.focus();
        }
      }}
    >
      <ChartPaletteContext.Provider value={pal}>
        <div
          ref={box}
          className="dk-stage"
          tabIndex={-1}
          data-hover={hover || undefined}
          data-dragging={draft || lifted ? "" : undefined}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => setHover("")}
        >
          {room.w > 0 && (
            <div
              ref={card}
              className="dk-card"
              data-testid="xe-box"
              data-shape={doc.ratio}
              style={{ left, top, width: W, height: H, transform: `scale(${s})`, background: pal.bg, color: pal.ink }}
            >
              {poster != null ? (
                <div className="dk-board" data-testid="rankings-shot" dangerouslySetInnerHTML={{ __html: poster }} />
              ) : (
                <>
                  <div className="dk-plot" style={{ left: geo.plot.x, top: geo.plot.y, width: plotW, height: plotH }}>
                    {picture}
                  </div>
                  <div
                    className="dk-title"
                    data-part="title"
                    style={{
                      left: geo.title.x,
                      top: geo.title.y - (geo.title.size * 5) / 6,
                      fontSize: geo.title.size,
                      lineHeight: `${geo.title.size * TITLE_PITCH}px`,
                      visibility: editing ? "hidden" : undefined,
                    }}
                  >
                    {lines.map((l, i) => (
                      <div key={i}>{l}</div>
                    ))}
                  </div>
                  <div
                    className="dk-foot"
                    style={{
                      left: geo.foot.x,
                      top: geo.foot.y - (geo.foot.size * 8) / 11,
                      fontSize: geo.foot.size,
                      lineHeight: `${(geo.foot.size * 14) / 11}px`,
                      color: pal.grey,
                    }}
                  >
                    mypriors.com
                  </div>
                </>
              )}
              {editing && (
                <textarea
                  className="dk-title-edit"
                  data-ui
                  aria-label="Title"
                  autoFocus
                  rows={boardData ? 2 : lines.length}
                  value={doc.title || name}
                  maxLength={120}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => edit({ title: e.target.value.replace(/\n/g, " ") }, "title")}
                  onBlur={() => setEditing(false)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      setEditing(false);
                      box.current?.focus();
                    }
                  }}
                  style={
                    boardData
                      ? {
                          left: Math.round((38 * Math.sqrt(W * H)) / 720),
                          top: Math.round((30 * Math.sqrt(W * H)) / 720),
                          width: W - 2 * Math.round((38 * Math.sqrt(W * H)) / 720),
                          fontSize: ((34 * Math.sqrt(W * H)) / 720) * t,
                          lineHeight: 1.14,
                          background: pal.bg,
                          color: pal.ink,
                        }
                      : {
                          left: geo.title.x,
                          top: geo.title.y - (geo.title.size * 5) / 6,
                          width: W - geo.title.x - 24,
                          fontSize: geo.title.size,
                          lineHeight: `${geo.title.size * TITLE_PITCH}px`,
                          color: pal.ink,
                        }
                  }
                />
              )}
            </div>
          )}
          {room.w > 0 && (
            <button
              type="button"
              className="dk-corner"
              data-corner
              aria-label="Drag to a free shape"
              style={{ left: left + W * s, top: top + H * s }}
            />
          )}
          {frozen != null && (
            <div
              className="dk-size"
              style={{ left: Math.min(left + W * s + 14, room.w - 104), top: Math.min(top + H * s + 14, room.h - 28) }}
            >
              {Math.round(W) * 3} × {Math.round(H) * 3}
            </div>
          )}
          <div
            ref={ghost}
            className="dk-ghost"
            hidden
            style={{
              background: pal.bg,
              color: pal.ink,
              fontFamily: fontsOf(pal).sans,
              fontSize: (geom.current?.font ?? 11) * zoom * s,
            }}
          />
          {pop}
        </div>
        <div className="dk-float dk-tl dk-history">
          <button type="button" aria-label="Undo" title="Undo" disabled={!hist.past.length} onClick={undo}>
            <IconArrowBackUp size={18} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Redo" title="Redo" disabled={!hist.future.length} onClick={redo}>
            <IconArrowForwardUp size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Start over"
            title="Start over"
            onClick={() => {
              commit(start);
              setSel(null);
            }}
          >
            <IconRestore size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="dk-float dk-tr">
          <button type="button" className="dk-close" aria-label="Close editor" onClick={onClose}>
            <IconX size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="dk-dock" data-ui>
          {Menu(
            "shape",
            current?.r ? (
              <i
                className="dk-shape-icon"
                style={{ width: current.r >= 1 ? 17 : 17 * current.r, height: current.r >= 1 ? 17 / current.r : 17 }}
              />
            ) : (
              <IconAspectRatio size={18} aria-hidden="true" />
            ),
            "Shape",
            current?.label ?? "Free",
            <div className="dk-shapes" role="group" aria-label="Image shape">
              {EDITOR_RATIOS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={doc.ratio === r.id}
                  onClick={() => {
                    shape(r.id);
                    setMenu("");
                  }}
                >
                  <span>
                    <i
                      className="dk-shape-icon"
                      data-free={r.r ? undefined : ""}
                      style={
                        r.r
                          ? { width: r.r >= 1 ? 22 : 22 * r.r, height: r.r >= 1 ? 22 / r.r : 22 }
                          : { width: 20, height: 15 }
                      }
                    />
                  </span>
                  {r.label}
                </button>
              ))}
            </div>,
          )}
          {boardData && (
            <>
              {Menu(
                "count",
                <IconListNumbers size={18} aria-hidden="true" />,
                "Models shown",
                `Top ${doc.board.top}`,
                <>
                  <div className="dk-seg" role="group" aria-label="Models shown">
                    {COUNTS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={doc.board.top === n}
                        onClick={() => setBoard({ top: n })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  {doc.board.gone.length > 0 && (
                    <button type="button" className="dk-link" onClick={() => setBoard({ gone: [] })}>
                      Put back {doc.board.gone.length} removed
                    </button>
                  )}
                </>,
              )}
              {Menu(
                "layout",
                <IconLayoutRows size={18} aria-hidden="true" />,
                "Layout",
                LAYOUTS.find((l) => l.id === doc.board.layout)!.label,
                <>
                  <div className="dk-seg" role="group" aria-label="Layout">
                    {LAYOUTS.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={doc.board.layout === l.id}
                        onClick={() => setBoard({ layout: l.id })}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                  {check("Lab logos", doc.board.logos, (logos) => setBoard({ logos }))}
                </>,
              )}
            </>
          )}
          {scatter && (
            <>
              {Menu(
                "names",
                <IconTags size={18} aria-hidden="true" />,
                "Names",
                "Names",
                <>
                  {range("Names shown", view.nameFraction ?? view.density, 0, 1, 0.01, (nameFraction) =>
                    set({ nameFraction }, "density"),
                  )}
                  {range("Name size", labelScale(view.labelScale), 0.75, 1.75, 0.05, (ls) =>
                    set({ labelScale: ls }, "scale"),
                  )}
                  {!split && doc.view.names && (
                    <button type="button" className="dk-link" onClick={() => set({ names: undefined })}>
                      Place all names automatically
                    </button>
                  )}
                </>,
              )}
              {Menu(
                "chart",
                <IconAdjustmentsHorizontal size={18} aria-hidden="true" />,
                "Chart",
                "Chart",
                <>
                  {showScale && (
                    <div className="dk-seg" role="group" aria-label="Scale">
                      {(["log", "linear"] as const).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          aria-pressed={(view.scale ?? defaultScale) === sc}
                          onClick={() => set({ scale: sc })}
                        >
                          {sc === "log" ? "Log" : "Linear"}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="dk-checks">
                    {canSplit && check("Split by lab", split, (on) => set({ split: on }))}
                    {check("Frontier", !!view.frontier, (frontier) => set({ frontier }))}
                    {check("Effort lines", !!view.links, (links) => set({ links }))}
                    {!split && check("Guide lines", view.guides !== false, (guides) => set({ guides }))}
                  </div>
                </>,
              )}
            </>
          )}
          {Menu(
            "theme",
            <i className="dk-theme-dot" style={{ background: pal.bg, borderColor: pal.ink }} />,
            "Theme",
            MAIN.concat(MORE)
              .find((x) => x.id === doc.theme)
              ?.name.replace(/^Priors /, "") ?? "Page",
            <div className="dk-themes-wrap">
              <div className="dk-themes" role="group" aria-label="Theme">
                {[...MAIN, ...(moreThemes ? MORE : [])].map(swatch)}
              </div>
              <button type="button" className="dk-link" onClick={() => setMoreThemes(!moreThemes)}>
                {moreThemes ? "Fewer themes" : "More themes"}
              </button>
            </div>,
            true,
          )}
          <div className="dk-stepper" role="group" aria-label="Text size">
            <button
              type="button"
              aria-label="Smaller text"
              disabled={t <= TEXT_RANGE.min}
              onClick={() => sized(t - 0.1)}
            >
              <IconMinus size={16} aria-hidden="true" />
            </button>
            <button type="button" title="Reset text size" onClick={() => sized(1)}>
              Text {Math.round(t * 100)}%
            </button>
            <button
              type="button"
              aria-label="Bigger text"
              disabled={t >= TEXT_RANGE.max}
              onClick={() => sized(t + 0.1)}
            >
              <IconPlus size={16} aria-hidden="true" />
            </button>
          </div>
          {tools && (
            <>
              <span className="dk-rule" />
              <div
                className="dk-models"
                onPointerDown={() => {
                  setMenu("");
                  setSel(null);
                }}
              >
                {tools}
              </div>
            </>
          )}
          <span className="dk-rule" />
          <button type="button" className="dk-primary" onClick={copyImage}>
            {said === "copied" ? <IconCheck size={17} aria-hidden="true" /> : <IconCopy size={17} aria-hidden="true" />}
            {said === "copied" ? "Copied" : said === "failed" ? "Could not copy" : "Copy image"}
          </button>
          <div className="dk-menu">
            <button
              type="button"
              className="dk-icon"
              aria-expanded={menu === "download"}
              aria-label="Download"
              title="Download"
              onClick={() => {
                setSel(null);
                setMenu(menu === "download" ? "" : "download");
              }}
            >
              {said === "saved" ? (
                <IconCheck size={18} aria-hidden="true" />
              ) : (
                <IconDownload size={18} aria-hidden="true" />
              )}
            </button>
            {menu === "download" && (
              <div className="dk-pop dk-menu-pop dk-list" data-end="" role="menu" aria-label="Download">
                <button type="button" role="menuitem" onClick={() => download("png")}>
                  Download PNG
                </button>
                <button type="button" role="menuitem" onClick={() => download("svg")}>
                  Download SVG
                </button>
              </div>
            )}
          </div>
          {link && (
            <button
              type="button"
              className="dk-icon"
              aria-label={said === "linked" ? "Link copied" : "Copy link"}
              title="Copy link"
              onClick={copyTheLink}
            >
              {said === "linked" ? (
                <IconCheck size={18} aria-hidden="true" />
              ) : (
                <IconLink size={18} aria-hidden="true" />
              )}
            </button>
          )}
          <span className="sr-only" role="status">
            {said === "copied"
              ? "Image copied"
              : said === "saved"
                ? `${fileStem(name)} saved`
                : said === "linked"
                  ? "Link copied"
                  : ""}
          </span>
        </div>
      </ChartPaletteContext.Provider>
    </dialog>
  );
}
