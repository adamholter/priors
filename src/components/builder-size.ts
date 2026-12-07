"use client";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { ChartSize } from "./chart/theme-tokens";

/**
 * Builder chart scale by viewport width. Mirrors the `--t` steps in builder.css: text and ranking rows
 * grow 1.1× from 1280px and 1.2× from 1600px, chart dots a little more, so big screens read as big.
 */
const STEPS: [number, ChartSize][] = [[0, { mark: 1.15 }], [1280, { text: 1.1, mark: 1.3, height: 1.12, row: 1.1 }], [1600, { text: 1.2, mark: 1.45, height: 1.25, row: 1.2 }]];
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

/** An element's width, kept current: [ref callback, width]. 0 until it has been measured. */
export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const attach = useCallback((el: T | null) => {
    ro.current?.disconnect();
    if (!el) return;
    setWidth(Math.round(el.getBoundingClientRect().width));
    ro.current = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.current.observe(el);
  }, []);
  return [attach, width];
}
