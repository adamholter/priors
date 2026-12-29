"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ECharts } from "echarts";
import { themeById } from "@/lib/page-presets";
import { plotZoom, type EditorState, type EditorView } from "@/lib/export-editor";
import { ChartPaletteContext, paletteFor, useChartPalette } from "./echarts";
import { ChartShare } from "./ChartShare";
import type { ScatterView } from "./scatter-option";
import type { ChartGeometry } from "./scatter/use-guides";
import type { Layout, PosterRow } from "./poster";
import DockEditor from "./DockEditor";
import PhoneEditor from "./PhoneEditor";
import { ZoomedPlot } from "./zoomed-plot";
import { FRAME_H, FRAME_W, TITLE_PITCH, placeGeometry } from "./export-frame";

/** Draws the chart at the image's size. An ECharts chart fills `chartRef`; anything else puts a function that returns its own SVG in `shot.svg`. A scatter tells `shot.onGeometry` where its dots and names landed. */
export type EditorPlot = (
  view: ScatterView,
  height: number,
  chartRef: { current: ECharts | null },
  shot: { width: number; svg: { current: (() => string | undefined) | null }; onGeometry?: (g: ChartGeometry) => void },
) => ReactNode;
/** What a model on the chart can be told to do, as on the page: ids are the chart's marks. */
export interface MarkActions {
  highlighted?: (id: string) => boolean;
  highlight?: (id: string) => void;
  hide: (id: string, wholeModel: boolean) => void;
}
export type EditorProps = {
  name: string;
  initial: EditorState;
  base: ScatterView;
  showScale: boolean;
  onClose: () => void;
  plot: EditorPlot;
  /** Which chart settings the editor offers: a scatter's, a leaderboard's rows', or none beyond the picture (the strengths chart, whose controls are in `tools`). */ controls?:
    "scatter" | "rows" | "picture";
  /** The chart's own scale when the view sets none. */ defaultScale?: "log" | "linear";
  /** Opened from a shared link: show the image as it was made, full screen, with Edit to change it. */ viewOnly?: boolean;
  /** The link that reopens this image. Left out for a chart that has no link of its own: Copy link is then not offered. */ link?: (
    state: EditorState,
  ) => string;
  /** A leaderboard's rows, which the desktop editor lays out itself to fit each shape; `heads` names the rows' extra figures and `note` says where they come from. */ board?: {
    rows: PosterRow[];
    heads?: string[];
    note?: string;
    /** How the picture arranges the models when it opens (the editor picks by shape otherwise). */ layout?: Layout;
  };
  marks?: MarkActions;
  /** A cost or time per task scatter: a tall picture of it splits by lab unless that is switched off. */ splittable?: boolean;
  /** The chart's own controls (star, left out, settings with its model list), shown in the desktop editor's bar. */ tools?: ReactNode;
};

/** A screen to arrange the image on with fingers: a phone, upright or on its side. */
const PHONE = "(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)";

/** A shared link's finished image, full screen, with Copy image and Download PNG, Edit and Close. */
function SharedImage({ name, initial, base, onClose, plot, onEdit }: EditorProps & { onEdit: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    chartRef = useRef<ECharts | null>(null),
    provided = useRef<(() => string | undefined) | null>(null);
  const getSvg = () => provided.current?.() ?? chartRef.current?.renderToSVGString();
  // The viewer scales the card to fit the window; the image itself keeps its exact size.
  const card = useRef<HTMLDivElement>(null),
    [fit, setFit] = useState(1);
  const size = { w: initial.w, h: initial.h };
  useEffect(() => {
    const measure = () => {
      const el = card.current;
      if (el)
        setFit(Math.min(1, (window.innerWidth - 48) / el.offsetWidth, (window.innerHeight - 96) / el.offsetHeight));
    };
    const raf = requestAnimationFrame(measure);
    addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", measure);
    };
  }, [size.w, size.h]);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  const site = useChartPalette(),
    preset = initial.theme ? themeById(initial.theme) : undefined,
    pal = preset ? paletteFor(preset) : site;
  const view: ScatterView = { ...base };
  for (const [k, v] of Object.entries(initial.view ?? ({} as EditorView)))
    if (v !== undefined) (view as unknown as Record<string, unknown>)[k] = v;
  view.split = initial.view?.split;
  const heading = initial.heading ?? initial.title ?? name,
    lines = heading.split("\n"),
    plain = lines.join(" ");
  const place = initial.place,
    plotW = size.w + (place?.pw ?? 0),
    plotH = size.h + (place?.ph ?? 0),
    geo = placeGeometry(plotW, plotH, place);
  const zoom = initial.view?.text ? plotZoom(size.w, size.h, initial.view.text) : (initial.view?.pageText ?? 1);
  return (
    <dialog
      ref={dialog}
      className="xe xe-viewer"
      aria-label={plain}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="xe-viewer-bar">
        <span className="cap">{plain}</span>
        <span className="flex items-center gap-2">
          <ChartPaletteContext.Provider value={pal}>
            <ChartShare name={name} title={heading} frame trim={false} place={place} getSvg={getSvg} />
          </ChartPaletteContext.Provider>
          <button type="button" className="xe-copy" onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="xe-copy" onClick={onClose} aria-label="Close">
            Close
          </button>
        </span>
      </div>
      <ChartPaletteContext.Provider value={pal}>
        <div className="xe-viewer-stage" style={{ height: (size.h + FRAME_H) * fit }}>
          <div
            ref={card}
            className="xe-card"
            style={{
              position: "relative",
              overflow: "hidden",
              flexShrink: 0,
              padding: 0,
              width: size.w + FRAME_W,
              height: size.h + FRAME_H,
              background: pal.bg,
              color: pal.ink,
              transform: `scale(${fit})`,
              transformOrigin: "top center",
            }}
          >
            <div
              style={{ position: "absolute", left: geo.plot.x, top: geo.plot.y, width: plotW, height: plotH }}
              data-testid="xe-box"
            >
              <ZoomedPlot
                plot={plot}
                view={view}
                width={plotW}
                height={plotH}
                zoom={zoom}
                chartRef={chartRef}
                svgRef={provided}
              />
            </div>
            <div
              className="xe-heading"
              style={{
                position: "absolute",
                whiteSpace: "nowrap",
                left: geo.title.x,
                top: geo.title.y - (geo.title.size * 5) / 6,
                fontSize: geo.title.size,
                lineHeight: `${geo.title.size * TITLE_PITCH}px`,
                fontFamily: "Newsreader, Georgia, serif",
              }}
            >
              {lines.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
            <div
              style={{
                position: "absolute",
                whiteSpace: "nowrap",
                left: geo.foot.x,
                top: geo.foot.y - (geo.foot.size * 8) / 11,
                fontSize: geo.foot.size,
                lineHeight: `${(geo.foot.size * 14) / 11}px`,
                fontFamily: "JetBrains Mono, Menlo, monospace",
                color: pal.grey,
              }}
            >
              mypriors.com
            </div>
          </div>
        </div>
      </ChartPaletteContext.Provider>
    </dialog>
  );
}

/** The screenshot editor: `PhoneEditor` on a phone, else `DockEditor`. A shared link first shows the finished image full screen, and Edit opens the editor on it. */
export default function ExportEditor(props: EditorProps) {
  const [viewing, setViewing] = useState(!!props.viewOnly),
    latest = useRef(props.initial),
    [start, setStart] = useState(props.initial);
  const [phone] = useState(() => window.matchMedia(PHONE).matches);
  // The editor sits beside the page's content, not inside the card that opened it, whose styles would reach its controls (a
  // gallery card once turned Copy image's words black on blue). On a themed page it stays inside the root that carries the theme.
  const [host] = useState(() => document.querySelector(".page-root") ?? document.body);
  const report = useCallback((s: EditorState) => {
    latest.current = s;
  }, []);
  const Editor = phone ? PhoneEditor : DockEditor;
  // A link's image keeps its own shape: only a picture opened fresh from the page (no heading yet) starts in the editor's.
  return createPortal(
    viewing ? (
      <SharedImage
        {...props}
        onEdit={() => {
          setStart({ ...latest.current, heading: latest.current.heading ?? props.name });
          setViewing(false);
        }}
      />
    ) : (
      <Editor {...props} initial={start} report={report} />
    ),
    host,
  );
}
