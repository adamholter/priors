"use client";
import { useEffect, useRef } from "react";
import type { ECharts } from "echarts";
import { scaleSvg } from "./export-frame";
import type { EditorPlot } from "./ExportEditor";
import type { ScatterView } from "./scatter-option";
import type { ChartGeometry } from "./scatter/use-guides";

/** The editor's plot, drawn at `zoom` times less than its room and enlarged to fill it, so type keeps pace with the picture. Its SVG comes out at the room's size. */
export function ZoomedPlot({
  plot,
  view,
  width,
  height,
  zoom,
  chartRef,
  svgRef,
  onGeometry,
}: {
  plot: EditorPlot;
  view: ScatterView;
  width: number;
  height: number;
  zoom: number;
  chartRef: { current: ECharts | null };
  svgRef: { current: (() => string | undefined) | null };
  onGeometry?: (g: ChartGeometry) => void;
}) {
  const inner = useRef<(() => string | undefined) | null>(null),
    w = Math.round(width / zoom),
    h = Math.round(height / zoom);
  useEffect(() => {
    svgRef.current = () => {
      const raw = inner.current?.() ?? chartRef.current?.renderToSVGString();
      return raw && zoom !== 1 ? scaleSvg(raw, width, height) : raw;
    };
  });
  return (
    <div style={{ width, height, overflow: "hidden" }}>
      <div
        style={{
          width: w,
          height: h,
          transform: zoom === 1 ? undefined : `scale(${width / w},${height / h})`,
          transformOrigin: "0 0",
        }}
      >
        {plot(view, h, chartRef, { width: w, svg: inner, onGeometry })}
      </div>
    </div>
  );
}
