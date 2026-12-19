"use client";
import type { RefObject } from "react";
import type { ECharts } from "echarts";
import { modelLabel } from "@/lib/metrics";
import { nameOrder, type ScatterPoint } from "./scatter-option";

/** Enlarge one mark, as hovering its dot does, or clear it. */
function emphasize(chart: ECharts | null | undefined, variantId: string | null) {
  if (!chart || chart.isDisposed()) return;
  chart.dispatchAction({ type: "downplay", seriesId: "marks" });
  if (!variantId) return;
  const series = (chart.getOption().series as { id?: string; data?: { id?: string }[] }[] | undefined)?.find((s) => s.id === "marks");
  const dataIndex = series?.data?.findIndex((d) => d.id === variantId) ?? -1;
  if (dataIndex >= 0) chart.dispatchAction({ type: "highlight", seriesId: "marks", dataIndex });
}

/** Under a scatter with its "Model names" slider at "All that fit": the models whose names had no room (model ids, best
 * score first). Pointing at one opens its best mark's card, as hovering the dot does. */
export function NoRoomNote({ ids, pts, chart, onPoint }: { ids: string[]; pts: ScatterPoint[]; chart: RefObject<ECharts | null>; onPoint: (p: ScatterPoint | null) => void }) {
  const best = new Map(nameOrder(pts).map((p) => [p.r.model.id, p]));
  const list = ids.flatMap((id) => best.get(id) ?? []);
  if (!list.length) return null;
  const show = (p: ScatterPoint | null) => { emphasize(chart.current, p?.r.variant.id ?? null); onPoint(p); };
  return <p className="cap mt-1.5 text-grey max-sm:px-4" role="status">
    No room for{list.map((p, i) => <span key={p.r.model.id}>{i === 0 ? " " : i === list.length - 1 ? " and " : ", "}<button type="button" className="cursor-default py-0.5 text-ink underline decoration-hair-2 underline-offset-[3px] hover:text-indigo hover:decoration-current focus-visible:text-indigo focus-visible:decoration-current" onPointerEnter={() => show(p)} onPointerLeave={() => show(null)} onFocus={() => show(p)} onBlur={() => show(null)}>{modelLabel(p.r)}</button></span>)}
  </p>;
}
