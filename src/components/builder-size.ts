"use client";
import { useCallback, useSyncExternalStore } from "react";
import { BUILDER_SIZES as STEPS } from "./chart/builder-sizes";
import type { ChartSize } from "./chart/theme-tokens";

const level = () => { let at = 0; STEPS.forEach(([w], i) => { if (window.innerWidth >= w) at = i; }); return at; };
const subscribe = (on: () => void) => { window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); };
const isPhone = () => window.innerWidth < 1024;
/** Below the two-column layout. False while server rendering, since the builder only draws in the browser. */
export const usePhone = () => useSyncExternalStore(subscribe, isPhone, () => false);
const NONE: ChartSize = {};
export function useBuilderSize(): ChartSize {
  const at = useSyncExternalStore(subscribe, level, () => -1);
  return at < 0 ? NONE : STEPS[at][1];
}

/** Follows a media query. False while the server renders; the data page only draws in the browser. */
export function useMedia(query: string) {
  const watch = useCallback((on: () => void) => { const m = window.matchMedia(query); m.addEventListener("change", on); return () => m.removeEventListener("change", on); }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches, () => false);
}

// Whether the drawer stands beside the page. The ranking it narrows reads this to fit the window (`RankColumns`).
let beside = false;
const watching = new Set<() => void>();
export const setBeside = (on: boolean) => { if (on !== beside) { beside = on; watching.forEach((f) => f()); } };
const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
export const useDrawerBeside = () => useSyncExternalStore(watch, () => beside, () => false);
