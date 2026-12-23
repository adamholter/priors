"use client";
import { createContext } from "react";
import type { ChartPreview } from "@/lib/chart-preview";

/** The server's drawing of the default cost chart, for the plot that is about to draw the same points. */
export const PlotPreviewContext = createContext<ChartPreview | undefined>(undefined);

/** The drawing itself, at the size for this window. The markup is our own (`src/lib/chart-preview.ts`), never a visitor's. */
export function PlotPreview({ preview }: { preview: ChartPreview }) {
  return <div className="chart-preview" aria-hidden="true"><style dangerouslySetInnerHTML={{ __html: preview.css }} /><div dangerouslySetInnerHTML={{ __html: preview.svg }} /></div>;
}

/** The chart section before the editor mounts: the real chart in the place ChartTabs will draw it. Nothing here answers yet, so nothing here takes focus. */
export function ChartSectionPreview({ preview }: { preview: ChartPreview }) {
  return <section className="dp-charts max-lg:hidden" inert data-chart-preview={preview.points}>
    <div className="chart-tabs">{preview.tabs.map((tab, i) => <button key={tab} type="button" tabIndex={-1} aria-selected={i === 0} role="tab">{tab}</button>)}</div>
    <div className="flex items-center min-h-8 mb-1"><h2 className="text-[24px]">{preview.title}</h2></div>
    <PlotPreview preview={preview} />
  </section>;
}
