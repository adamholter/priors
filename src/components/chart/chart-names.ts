"use client";
/**
 * How many names a scatter's last label layout had room for, by chart anchor, for the "Model names" slider in its
 * settings, which the page draws outside the chart. A tiny store rather than React state, so a chart's settings
 * re-render only when its own count changes.
 */
import { useSyncExternalStore } from "react";

const fits = new Map<string, number>();
const listeners = new Set<() => void>();

/** `fit` undefined: the chart has no count (a time axis names models without this layout). */
export function reportChartNames(anchor: string, fit: number | undefined) {
  if (fits.get(anchor) === fit) return;
  if (fit == null) fits.delete(anchor);
  else fits.set(anchor, fit);
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

/** How many names had room on the chart with this anchor ("All that fit"), once it has laid them out. */
export function useChartNames(anchor: string | undefined): number | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (anchor ? fits.get(anchor) : undefined),
    () => undefined,
  );
}

/** How many names the slider keeps at `share` (0 to 1) of the `fit` that had room. */
export const keptNames = (share: number, fit: number) => Math.round(Math.max(0, Math.min(1, share)) * fit);
