import type { Benchmark } from "./types";

/** How the site words a benchmark whose scores are not one reasoning effort each. */
export const EFFORT_BASIS: Record<
  NonNullable<Benchmark["effortBasis"]>,
  { fact: string; tip: string; row: string; label: string }
> = {
  "best-measured": {
    fact: "Best setting",
    tip: "Best measured setting per model, not one reasoning effort.",
    row: "best measured setting",
    label: "best measured",
  },
  averaged: {
    fact: "Effort average",
    tip: "Each score is the model's average over several reasoning efforts, not one of them.",
    row: "effort average",
    label: "effort average",
  },
};
