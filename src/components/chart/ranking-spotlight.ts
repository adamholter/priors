"use client";
import { useEffect, useSyncExternalStore, type RefObject } from "react";

let source: HTMLElement | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const current = () => source?.dataset.spotlightModel ?? null;
export const useSpotlightModel = () => useSyncExternalStore(subscribe, current, () => null);

/** Rows (and columns in the design lab) are links or buttons. Listen once per list, without changing their click behavior. */
export function useRankingSpotlight(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const row = (el: EventTarget | null) =>
      el instanceof Element ? el.closest<HTMLElement>("[data-spotlight-model]") : null;
    let active: HTMLElement | null = null,
      touch = false;
    const set = (next: HTMLElement | null) => {
      if (next === active) return;
      if (next || source === active) {
        source = next;
        listeners.forEach((fn) => fn());
      }
      active = next;
    };
    const clear = () => set(null);
    const over = (e: PointerEvent) => {
      touch = e.pointerType === "touch";
      if (!touch && !e.buttons && row(e.target) !== row(e.relatedTarget)) set(row(e.target));
    };
    const out = (e: PointerEvent) => {
      if (row(e.relatedTarget) !== active) clear();
    };
    const down = (e: PointerEvent) => {
      touch = e.pointerType === "touch";
      if (touch) clear();
    };
    const focus = (e: FocusEvent) => {
      if (!touch) set(row(e.target));
    };
    const key = (e: KeyboardEvent) => {
      touch = false;
      if (e.key === "Escape") clear();
    };
    const changed = new MutationObserver(() => {
      if (active && !list.contains(active)) clear();
    });
    changed.observe(list, { childList: true });
    list.addEventListener("pointerover", over);
    list.addEventListener("pointerout", out);
    list.addEventListener("pointerdown", down);
    list.addEventListener("focusin", focus);
    list.addEventListener("focusout", clear);
    list.addEventListener("pointercancel", clear);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      changed.disconnect();
      list.removeEventListener("pointerover", over);
      list.removeEventListener("pointerout", out);
      list.removeEventListener("pointerdown", down);
      list.removeEventListener("focusin", focus);
      list.removeEventListener("focusout", clear);
      list.removeEventListener("pointercancel", clear);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("blur", clear);
    };
  }, [ref]);
}
