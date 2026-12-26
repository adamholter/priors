import type { Benchmark } from "@/data/types";

/** A benchmark's published value, the way its page and share card print it. Client-safe: no server imports. */
export function formatBenchValue(b: Pick<Benchmark, "unit">, v: number) {
  if (b.unit === "percent") return `${v.toFixed(1)}%`;
  if (b.unit === "usd") {
    // A cost under a cent keeps two digits instead of reading $0.00.
    const a = Math.abs(v);
    return `${v < 0 ? "-" : ""}$${a >= 100 ? Math.round(a).toLocaleString("en-US") : a > 0 && a < 0.01 ? +a.toPrecision(2) : a.toFixed(2)}`;
  }
  if (b.unit === "seconds") return `${v.toFixed(v >= 10 ? 0 : 1)}s`;
  return v.toFixed(b.unit === "elo" ? 0 : 1);
}
