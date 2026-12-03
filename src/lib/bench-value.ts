import type { Benchmark } from "@/data/types";

/** A benchmark result as the model page prints it. */
export function fmtValue(unit: Benchmark["unit"], v: number) {
  if (unit === "percent") return `${v.toFixed(1)}%`;
  if (unit === "usd") return `$${v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2)}`;
  if (unit === "seconds") return `${v.toFixed(v >= 10 ? 0 : 1)}s`;
  return v.toFixed(unit === "elo" ? 0 : 1);
}
