import type { Benchmark } from "@/data/types";
import { formatBenchValue } from "./benchmark-format";

/** A benchmark result as the model page prints it. */
export const fmtValue = (unit: Benchmark["unit"], v: number) => formatBenchValue({ unit }, v);
