"use client";
import { useMemo } from "react";
import { arrangeMetrics } from "@/lib/gallery-layout";
import type { GalleryMetric, Section } from "../../../convex/validators";
import type { ChartsModel } from "../Builder";
import { ChartTabs, type Entry } from "../ChartTabs";
import { useScatterView, type OwnerView } from "../chart/ScoreScatter";

/** The sections a visitor sees as one block of chart tabs. */
export const CHART_KINDS = new Set<Section["kind"]>(["pareto", "speed", "gallery"]);

/**
 * An index's charts as the data page draws them: cost first if the page shows it, then More metrics in the owner's order, hidden ones
 * left out. Each chart opens on the owner's saved view, and the cost chart keeps the view a visitor last chose on it.
 */
export function ProfileCharts({
  model,
  costId,
  costView,
  gallery,
  metrics,
  speed,
  height,
  resolve,
}: {
  model: Omit<ChartsModel, "paretoView" | "setParetoView">;
  costId?: string;
  costView?: OwnerView;
  gallery: boolean;
  metrics?: GalleryMetric[];
  speed: boolean;
  height: number;
  resolve: (c: string) => string;
}) {
  const [paretoView, setParetoView] = useScatterView(`page-pareto-${costId ?? "none"}`, "scatter", true, costView);
  const hasCost = !!costId;
  const pick = useMemo(
    () => (list: Entry[]) => {
      const out = hasCost ? list.filter((e) => e.id === "cost") : [],
        rest = list.filter((e) => e.id !== "cost");
      if (gallery) out.push(...arrangeMetrics(rest, metrics).filter((e) => !e.hidden));
      if (speed && !out.some((e) => e.id === "speed")) out.push(...rest.filter((e) => e.id === "speed"));
      return out;
    },
    [hasCost, gallery, metrics, speed],
  );
  const owners = useMemo(
    () => new Map((metrics ?? []).flatMap((m) => (m.view ? [[m.id, m.view] as const] : []))),
    [metrics],
  );
  return (
    <ChartTabs
      b={{ ...model, paretoView, setParetoView }}
      height={height}
      pick={pick}
      resolve={resolve}
      owners={owners}
    />
  );
}
