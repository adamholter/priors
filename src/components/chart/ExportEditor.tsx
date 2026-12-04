"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ECharts } from "echarts";
import { IconCheck, IconLink, IconX } from "@tabler/icons-react";
import { PAGE_PRESETS, THEME_CHOICES, themeById } from "@/lib/page-presets";
import { EDITOR_MAX, EDITOR_MIN, EDITOR_RATIOS, clampSize, ratioOf, sizeForRatio, type EditorState, type EditorView } from "@/lib/export-editor";
import { labelScale } from "./label-size";
import { ChartPaletteContext, paletteFor, useChartPalette } from "./echarts";
import { ChartShare } from "./ChartShare";
import type { ScatterView } from "./scatter-option";
import { copyLink } from "@/lib/short-link";
import CanvasEditor from "./CanvasEditor";
import PhoneEditor from "./PhoneEditor";
import type { ChartGeometry } from "./ScoreScatter";
import { FRAME_H, FRAME_W, placeGeometry } from "./export-frame";

const THEMES = [{ id: "site", name: "Current page" }, ...[...THEME_CHOICES, PAGE_PRESETS.find((p) => p.id === "night")!].map((p) => ({ id: p.id, name: p.name }))];

/** Draws the chart at the image's size. An ECharts chart fills `chartRef`; anything else puts a function that returns its own SVG in `shot.svg`. A scatter tells `shot.onGeometry` where its dots and names landed. */
export type EditorPlot = (view: ScatterView, height: number, chartRef: { current: ECharts | null }, shot: { width: number; svg: { current: (() => string | undefined) | null }; onGeometry?: (g: ChartGeometry) => void }) => ReactNode;
/** A screen to arrange the image on with fingers: a phone, upright or on its side. */
const PHONE = "(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)";

/**
 * The screenshot editor: the chart at the size of the image, resizable by dragging its corner or by ratio, with its own
 * theme, title and chart settings. Everything it holds goes into the link (`xe`), so the link opens this modal over the same page.
 */
function ClassicEditor({ name, initial, base, showScale, onClose, link, plot, viewOnly = false, defaultScale = "linear", controls = "scatter", labBar, report, onEditCanvas }: {
  name: string; initial: EditorState; base: ScatterView; showScale: boolean; onClose: () => void; labBar?: ReactNode; report?: (state: EditorState) => void; onEditCanvas?: () => void;
  /** Which chart settings the editor offers: a scatter's, or only the label size for the leaderboard's rows. */ controls?: "scatter" | "rows";
  /** The chart's own scale when the view sets none. */ defaultScale?: "log" | "linear";
  /** Opened from a shared link: show the image as it was made, full screen, with Edit to change it. */
  viewOnly?: boolean;
  /** The link that reopens this image. Left out for a chart that has no link of its own yet: Copy link is then not offered. */
  link?: (state: EditorState) => string;
  plot: EditorPlot;
}) {
  const dialog = useRef<HTMLDialogElement>(null), chartRef = useRef<ECharts | null>(null), provided = useRef<(() => string | undefined) | null>(null);
  const getSvg = () => provided.current?.() ?? chartRef.current?.renderToSVGString();
  const [size, setSize] = useState(() => clampSize(initial.w, initial.h));
  const [ratio, setRatio] = useState(initial.ratio ?? "free");
  const [theme, setTheme] = useState(initial.theme ?? "site");
  const [title, setTitle] = useState(initial.title ?? "");
  const [over, setOver] = useState<EditorView>(initial.view ?? {});
  const [copied, setCopied] = useState(false);
  const [viewing, setViewing] = useState(viewOnly);
  // The viewer scales the card to fit the window; the image itself keeps its exact size.
  const card = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1), [cardH, setCardH] = useState<number>();
  useEffect(() => {
    if (!viewing) return;
    const measure = () => { const el = card.current; if (el) { setFit(Math.min(1, (window.innerWidth - 48) / el.offsetWidth, (window.innerHeight - 96) / el.offsetHeight)); setCardH(el.offsetHeight); } };
    const raf = requestAnimationFrame(measure);
    addEventListener("resize", measure);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", measure); };
  }, [viewing, size]);
  const site = useChartPalette();
  const preset = theme === "site" ? undefined : themeById(theme);
  const pal = preset ? paletteFor(preset) : site;
  const view: ScatterView = { ...base };
  for (const [k, v] of Object.entries(over)) if (v !== undefined) (view as unknown as Record<string, unknown>)[k] = v;
  const set = (patch: EditorView) => setOver((o) => ({ ...o, ...patch }));
  // The link records the whole view as drawn (not only what was changed here) and the heading, so its preview can redraw this exact image.
  const state = (): EditorState => ({ place: initial.place, ...size, ratio, theme: theme === "site" ? undefined : theme, title: title.trim() || undefined, heading: title.trim() || name,
    view: { scale: showScale ? view.scale : undefined, frontier: !!view.frontier, links: !!view.links, guides: view.guides !== false, density: view.density, labelScale: view.labelScale, allModels: view.allModels || undefined, paretoOnly: view.paretoOnly || undefined, names: view.names } });

  useEffect(() => { const d = dialog.current; if (d && !d.open) d.showModal(); }, []);
  useEffect(() => { report?.(state()); });

  const lock = ratioOf(ratio);
  const resize = (w: number, h?: number) => setSize(lock ? sizeForRatio(w, lock) : clampSize(w, h ?? size.h));
  const pickRatio = (id: string) => { setRatio(id); const r = ratioOf(id); if (r) setSize(sizeForRatio(size.w, r)); };
  const drag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const x0 = e.clientX, y0 = e.clientY, { w, h } = size;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => setSize(lock ? sizeForRatio(w + m.clientX - x0, lock) : clampSize(w + m.clientX - x0, h + m.clientY - y0));
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  const copy = async () => {
    if (!link) return;
    const url = link(state());
    try { await copyLink(url); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { window.history.replaceState(null, "", url); }
  };

  const heading = title.trim() || name;
  const place = initial.place, plotW = size.w + (place?.pw ?? 0), plotH = size.h + (place?.ph ?? 0), geo = viewing && place ? placeGeometry(plotW, plotH, place) : undefined;
  const cardEl = geo ? (
    <div ref={card} className="xe-card" style={{ position: "relative", overflow: "hidden", flexShrink: 0, padding: 0, width: size.w + FRAME_W, height: size.h + FRAME_H, background: pal.bg, color: pal.ink, transform: `scale(${fit})`, transformOrigin: "top center" }}>
      <div style={{ position: "absolute", left: geo.plot.x, top: geo.plot.y, width: plotW, height: plotH }} data-testid="xe-box">{plot(view, plotH, chartRef, { width: plotW, svg: provided })}</div>
      <div style={{ position: "absolute", whiteSpace: "nowrap", left: geo.title.x, top: geo.title.y - geo.title.size * 5 / 6, fontSize: geo.title.size, lineHeight: `${geo.title.size * 13 / 12}px`, fontFamily: "Newsreader, Georgia, serif" }}>{heading}</div>
      <div style={{ position: "absolute", whiteSpace: "nowrap", left: geo.foot.x, top: geo.foot.y - geo.foot.size * 8 / 11, fontSize: geo.foot.size, lineHeight: `${geo.foot.size * 14 / 11}px`, fontFamily: "JetBrains Mono, Menlo, monospace", color: pal.grey }}>mypriors.com</div>
    </div>
  ) : (
    <div ref={card} className="xe-card" style={{ background: pal.bg, color: pal.ink, ...(viewing ? { transform: `scale(${fit})`, transformOrigin: "top center" } : {}) }}>
      <div className="xe-title" style={{ fontFamily: "Newsreader, Georgia, serif", color: pal.ink }}>{heading}</div>
      <div className="xe-box" style={{ width: size.w, height: size.h }} data-testid="xe-box">
        {plot(view, size.h, chartRef, { width: size.w, svg: provided })}
        {!viewing && <button type="button" className="xe-grip" aria-label="Drag to resize" title="Drag to resize" onPointerDown={drag} style={{ color: pal.grey }} />}
      </div>
      <div className="xe-foot" style={{ color: pal.grey }}>mypriors.com</div>
    </div>
  );
  if (viewing) return <dialog ref={dialog} className="xe xe-viewer" aria-label={heading} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="xe-viewer-bar">
      <span className="cap">{heading}</span>
      <span className="flex items-center gap-2">
        <ChartPaletteContext.Provider value={pal}><ChartShare name={name} title={heading} frame trim={false} place={place} getSvg={getSvg} /></ChartPaletteContext.Provider>
        <button type="button" className="xe-copy" onClick={() => onEditCanvas ? onEditCanvas() : setViewing(false)}>Edit</button>
        <button type="button" className="xe-copy" onClick={onClose} aria-label="Close">Close</button>
      </span>
    </div>
    <ChartPaletteContext.Provider value={pal}><div className="xe-viewer-stage" style={{ height: cardH ? cardH * fit : undefined }}>{cardEl}</div></ChartPaletteContext.Provider>
  </dialog>;
  return <dialog ref={dialog} className="xe" aria-label={`Edit ${name} screenshot`} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <ChartPaletteContext.Provider value={pal}>
      <div className="xe-stage" style={labBar ? { paddingTop: 52 } : undefined}>{cardEl}</div>
    </ChartPaletteContext.Provider>
    {labBar && <div className="xe-labbar">{labBar}</div>}
    <aside className="xe-side">
      <header><h2>Edit screenshot</h2><button type="button" onClick={onClose} aria-label="Close editor"><IconX size={16} aria-hidden="true" /></button></header>
      <section>
        <h3>Shape</h3>
        <div className="xe-row" role="group" aria-label="Aspect ratio">{EDITOR_RATIOS.map((r) => <button key={r.id} type="button" aria-pressed={ratio === r.id} onClick={() => pickRatio(r.id)}>{r.label}</button>)}</div>
        <div className="xe-size">
          <label>Width<input type="number" min={EDITOR_MIN.w} max={EDITOR_MAX} value={size.w} onChange={(e) => resize(Number(e.target.value) || size.w)} /></label>
          <label>Height<input type="number" min={EDITOR_MIN.h} max={EDITOR_MAX} value={size.h} disabled={!!lock} onChange={(e) => resize(size.w, Number(e.target.value) || size.h)} /></label>
        </div>
      </section>
      <section>
        <h3>Look</h3>
        <label className="xe-field">Theme<select value={theme} onChange={(e) => setTheme(e.target.value)}>{THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="xe-field">Title<input type="text" value={title} maxLength={120} placeholder={name} onChange={(e) => setTitle(e.target.value)} /></label>
      </section>
      <section>
        <h3>Chart</h3>
        {controls === "scatter" && <>
        {showScale && <label className="xe-field">Scale<select value={view.scale ?? defaultScale} onChange={(e) => set({ scale: e.target.value as "log" | "linear" })}><option value="log">Log</option><option value="linear">Linear</option></select></label>}
        <label className="xe-check"><input type="checkbox" checked={!!view.frontier} onChange={(e) => set({ frontier: e.target.checked })} />Pareto frontier</label>
        <label className="xe-check"><input type="checkbox" checked={!!view.links} onChange={(e) => set({ links: e.target.checked })} />Effort lines</label>
        <label className="xe-check"><input type="checkbox" checked={view.guides !== false} onChange={(e) => set({ guides: e.target.checked })} />Guide lines</label>
        <label className="xe-field">Labels <span>{view.density === 0 ? "Frontier only" : view.density === 1 ? "All" : `${Math.round(view.density * 100)}%`}</span><input type="range" min={0} max={1} step={0.05} value={view.density} onChange={(e) => set({ density: Number(e.target.value) })} /></label>
        </>}
        <label className="xe-field">Label size <span>{Math.round(labelScale(view.labelScale) * 100)}%</span><input type="range" min={75} max={175} step={5} value={Math.round(labelScale(view.labelScale) * 100)} onChange={(e) => set({ labelScale: Number(e.target.value) / 100 })} /></label>
      </section>
      <footer>
        <ChartPaletteContext.Provider value={pal}><ChartShare name={name} title={heading} frame trim={false} getSvg={getSvg} /></ChartPaletteContext.Provider>
        {link && <button type="button" className="xe-copy" onClick={copy}>{copied ? <IconCheck size={14} aria-hidden="true" /> : <IconLink size={14} aria-hidden="true" />}{copied ? "Link copied" : "Copy link"}</button>}
      </footer>
    </aside>
  </dialog>;
}

export type EditorProps = Parameters<typeof ClassicEditor>[0];

/** The screenshot editor: `PhoneEditor` on a phone, else `CanvasEditor`. A shared link first shows the finished image full screen, and Edit opens the editor on it. */
export default function ExportEditor(props: EditorProps) {
  const [viewing, setViewing] = useState(!!props.viewOnly), latest = useRef(props.initial), [start, setStart] = useState(props.initial);
  const [phone] = useState(() => window.matchMedia(PHONE).matches);
  const report = useCallback((s: EditorState) => { latest.current = { ...s, place: s.place ?? latest.current.place }; }, []);
  if (viewing) return <ClassicEditor key="viewer" {...props} viewOnly report={report} onEditCanvas={() => { setStart(latest.current); setViewing(false); }} />;
  const Editor = phone ? PhoneEditor : CanvasEditor;
  return <Editor key="editor" {...props} initial={start} report={report} />;
}
