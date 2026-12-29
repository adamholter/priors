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

// Only fields changed since the render belong to this edit. An omitted field can be an intentional reset.
function mergeFields<T extends object>(shown: T, current: T, next: T): T {
  if (shown === current) return next;
  if (shown === next) return current;
  const result = { ...current };
  for (const key of Object.keys(shown) as (keyof T)[]) if (!Object.hasOwn(next, key)) delete result[key];
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (!Object.hasOwn(shown, key) || !Object.is(shown[key], next[key])) result[key] = next[key];
  }
  return result;
}

/** Two controls can send complete copies of the same render before either edit has painted.
 * Each weight has its own slider. Other settings, including lists, change as a unit. */
export function mergeEdit(shown: IndexConfig, current: IndexConfig, next: IndexConfig): IndexConfig {
  if (shown === current) return next;
  const result = mergeFields(shown, current, next);
  if (next.weights !== shown.weights && current.weights !== shown.weights && Object.keys(next.weights).length) {
    result.weights = mergeFields(shown.weights, current.weights, next.weights);
  }
  return result;
}
