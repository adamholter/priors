import type { IndexConfig } from "@/engine";

// Only these fields are applied after scoring. In particular, efforts (unlike
// rankingEfforts) can affect the cost fit, and highlights change visibility.
const display = ["taskColumns", "rankingVariants", "rankingEfforts", "paretoVariants", "speedTiers"] as const;

// Keep one set of scoring inputs per Builder. New config fields invalidate by default.
export function builderInputs() {
  let last: IndexConfig | undefined;
  return (config: IndexConfig) => {
    const next = { ...config };
    for (const key of display) delete next[key];
    const keys = Object.keys(next) as (keyof IndexConfig)[];
    const previous = last;
    if (
      previous &&
      keys.length === Object.keys(previous).length &&
      keys.every((key) => Object.hasOwn(previous, key) && Object.is(previous[key], next[key]))
    )
      return previous;
    last = next;
    return next;
  };
}

// Reuse only the untouched starting mix on return visits. A refreshed or adjusted
// snapshot gets its own entry, and saved mixes and plan preferences bypass it.
export function defaultScoreCache<S extends object, T, R>(score: (snapshot: S, config: IndexConfig, reuse?: R) => T) {
  const cache = new WeakMap<S, T>();
  return (snapshot: S, config: IndexConfig, pristine: boolean, reuse?: R) => {
    if (!pristine) return score(snapshot, config, reuse);
    if (!cache.has(snapshot)) cache.set(snapshot, score(snapshot, config, reuse));
    return cache.get(snapshot)!;
  };
}
