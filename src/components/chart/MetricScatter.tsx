"use client";
import type { ReactNode } from "react";
import type { Lab } from "@/data/types";
import type { ScatterPoint, ScatterView } from "./scatter-option";
import { ScoreScatter } from "./ScoreScatter";
import type { ChartLinkParams } from "./ChartLink";

export type MetricPoint = ScatterPoint;

/** Index-score-vs-metric scatter used by the metric gallery. */
export function MetricScatter({
  pts,
  labs,
  splittable,
  xLabel,
  xName,
  scale = "linear",
  better = "lower",
  formatX,
  formatValue,
  height = 400,
  aria,
  actions,
  view,
  exportName,
  anchor,
  linkParams,
  title,
}: {
  pts: MetricPoint[];
  labs: Lab[];
  /** Time per task: can be split by lab. */ splittable?: boolean;
  xLabel: string;
  xName: string;
  scale?: "linear" | "log" | "time";
  better?: "lower" | "higher";
  formatX: (x: number) => string;
  formatValue?: (x: number) => string;
  height?: number;
  aria: string;
  actions?: ReactNode;
  view: ScatterView;
  exportName?: string;
  anchor?: string;
  linkParams?: ChartLinkParams;
  title?: ReactNode;
}) {
  return (
    <ScoreScatter
      splittable={splittable}
      pts={pts}
      labs={labs}
      better={better}
      xName={xName}
      xUnit={xLabel}
      scale={scale}
      formatX={formatX}
      formatValue={formatValue}
      height={height}
      aria={aria}
      title={title}
      actions={actions}
      view={view}
      exportName={exportName ?? xName}
      anchor={anchor}
      linkParams={linkParams}
    />
  );
}
