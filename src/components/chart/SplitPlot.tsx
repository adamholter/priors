"use client";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { Lab } from "@/data/types";
import { modelLabel } from "@/lib/metrics";
import { markColor, useChartPalette } from "./echarts";
import { fontsOf } from "./poster";
import { useScoreAxis } from "./score-axis";
import { featuredPoints, type ScatterPoint, type ScatterView } from "./scatter-option";
import { splitSvg } from "./split-svg";
import "./split-plot.css";

/** The Pareto split by lab (split-svg.ts) in the page's palette, or the screenshot editor's. Pointing at a model lights it in every panel. */
export default function SplitPlot({ pts, labs, better, scale, view, formatX, formatValue, xName, starred, width, height, svgRef, onPick, onMenu }: {
  pts: ScatterPoint[]; labs: Lab[]; better: "lower" | "higher"; scale: "log" | "linear"; view: ScatterView; formatX: (x: number) => string; formatValue?: (x: number) => string; xName: string; /** Highlighted items, as the page holds them. */ starred?: string[];
  /** The width to draw at; measured from the page when left out. */ width?: number; height: number; /** Receives the function that returns the drawing, for exports. */ svgRef?: { current: (() => string | undefined) | null };
  onPick?: (p: ScatterPoint) => void; onMenu?: (p: ScatterPoint, x: number, y: number) => void;
}) {
  const pal = useChartPalette(), axis = useScoreAxis(), box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(0);
  useEffect(() => { const el = box.current; if (!el || width) return; const ro = new ResizeObserver(([e]) => setMeasured(Math.round(e.contentRect.width))); ro.observe(el); return () => ro.disconnect(); }, [width]);
  const W = width ?? measured;
  const svg = useMemo(() => {
    if (!W) return "";
    const lab = new Map(labs.map((l) => [l.id, l])), color = (id: string) => markColor(lab.get(id)?.color, pal, id) ?? pal.grey;
    return splitSvg(pts.map((p) => ({ id: p.r.variant.id, model: p.r.model.id, name: modelLabel(p.r), lab: p.r.model.labId, x: p.x, score: p.r.score, color: color(p.r.model.labId),
      tip: `${p.r.variant.sourceModel?.name ?? modelLabel(p.r)}${p.r.variant.effort === "default" ? "" : ` ${p.r.variant.effort}`} · ${axis.format(p.r.score)} · ${(formatValue ?? formatX)(p.raw ?? p.x)}` })), {
      width: W, height, better, scale, formatX, formatY: (v) => axis.format(v).replace(/\.0(?!\d)/, ""), xName, yName: axis.name, links: view.links, frontier: view.frontier, density: view.density, labelScale: view.labelScale, dotScale: view.dotScale, lineScale: view.lineScale,
      starred: new Set(featuredPoints(pts, starred ?? []).map((p) => p.r.variant.id)), labName: (id) => lab.get(id)?.name ?? id, labColor: color, pal: { bg: pal.bg, ink: pal.ink, ink2: pal.ink2, grey: pal.grey, hair: pal.hair, ...fontsOf(pal) },
    });
  }, [W, height, pts, labs, pal, axis, better, scale, view.links, view.frontier, view.density, view.labelScale, view.dotScale, view.lineScale, formatX, formatValue, xName, starred]);
  useEffect(() => { if (!svgRef) return; svgRef.current = () => svg; return () => { svgRef.current = null; }; }, [svgRef, svg]);
  const find = (e: MouseEvent) => { const id = (e.target as Element).closest("[data-v]")?.getAttribute("data-v"); return id ? pts.find((p) => p.r.variant.id === id) : undefined; };
  const light = (model?: string | null) => box.current?.querySelectorAll("[data-m]").forEach((n) => n.classList.toggle("hot", !!model && n.getAttribute("data-m") === model));
  return <div ref={box} className="split-plot" data-testid="split-plot" style={{ width: width ?? "100%", height }}
    onPointerOver={(e) => light((e.target as Element).closest("[data-m]")?.getAttribute("data-m"))} onPointerLeave={() => light()}
    onClick={(e) => { const p = find(e); if (p) onPick?.(p); }} onContextMenu={(e) => { const p = find(e); if (p && onMenu) { e.preventDefault(); e.stopPropagation(); onMenu(p, e.clientX, e.clientY); } }}
    dangerouslySetInnerHTML={{ __html: svg }} />;
}
