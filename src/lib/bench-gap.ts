import { fmtValue } from "@/lib/bench-value";
import { benchRows, type ViewBenchmark, type ViewField } from "@/lib/model-view";

/* How far a model's result is from its nearest rival's on one benchmark, in the benchmark's own unit. */

type Unit = ViewBenchmark["unit"];
export interface Rival {
  id: string;
  name: string;
  value: number;
}
/** Every other model's best result on a benchmark, best first. */
export function rivals(field: ViewField, b: ViewBenchmark, modelId: string, name: (id: string) => string): Rival[] {
  const seen = new Set<string>([modelId]),
    out: Rival[] = [];
  for (const r of benchRows(field, b))
    if (!seen.has(r.modelId)) {
      seen.add(r.modelId);
      out.push({ id: r.modelId, name: field.names[r.modelId] ?? name(r.modelId), value: r.value });
    }
  return out;
}
/** As the model page prints a result, except that a cost under a cent keeps a digit instead of reading $0.00. */
export const fmtResult = (unit: Unit, v: number) =>
  unit === "usd" && v > 0 && v < 0.01 ? `$${+v.toPrecision(1)}` : fmtValue(unit, v);
/** A difference. One too small for the unit's usual decimals keeps a real digit. */
function fmtGap(unit: Unit, d: number) {
  if (d < (unit === "elo" ? 0.5 : 0.05)) {
    const n = +d.toPrecision(1);
    return unit === "usd" ? `$${n}` : unit === "seconds" ? `${n}s` : `${n}`;
  }
  if (d >= 100 && unit !== "usd" && unit !== "seconds") return `${Math.round(d)}`;
  return unit === "percent" ? d.toFixed(1) : fmtValue(unit, d);
}
/** How far ahead of the next model, or behind the leader. */
export function gapOf(
  b: Pick<ViewBenchmark, "unit" | "higherIsBetter">,
  value: number,
  others: Rival[],
): { sign: string; text: string } {
  const top = others[0];
  if (!top) return { sign: "", text: "only result" };
  if (top.value === value) {
    const n = others.filter((o) => o.value === value).length;
    return { sign: "", text: `tied with ${top.name}${n > 1 ? ` and ${n - 1} more` : ""}` };
  }
  const lower = b.higherIsBetter === false,
    ahead = lower ? value < top.value : value > top.value,
    d = fmtGap(b.unit, Math.abs(value - top.value));
  return lower
    ? { sign: d, text: `${ahead ? "under" : "above"} ${top.name}` }
    : { sign: `${ahead ? "+" : "-"}${d}`, text: `${ahead ? "over" : "behind"} ${top.name}` };
}
