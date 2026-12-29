"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { Snapshot } from "@/data/types";
import type { IndexResult } from "@/engine";
import { MixEditor, type BuilderModel } from "./Builder";
import { setBeside } from "./builder-size";
import { onPinned, unpinSettings } from "./chart/settings-pin";
import "./mix-drawer.css";

/** Anything drawn over the mix that Escape closes first: while one is up, the mix stays. */
export const ABOVE_MIX =
  'dialog[open], .bench-sheet, .family-menu, .mix-menu-panel, .source-pop, details[name="chart-settings"][open], .chart-share-pop, .share-options, .chart-context-menu, .star-panel, .star-sheet-root, .chart-expanded, .chart-method-pop, .account-popover, .ask:not([data-beside])';
/** How far the sheet's title row is dragged down before letting go closes it. */
const PULL = 64;

/**
 * The mix beside the ranking: a drawer on the right from 1024px, a sheet over the lower window below that. It is one element either way,
 * so crossing the width keeps the editor (an open benchmark list or dialog included), and it stays mounted while closed: the calculation
 * settings hold the check for newer data. It closes with its corner button, Escape from anywhere, and on a phone a downward drag.
 */
export function MixDrawer({ b, wide }: { b: BuilderModel; wide: boolean }) {
  const open = b.mixOpen,
    close = b.setMixChoice;
  const box = useRef<HTMLDivElement>(null),
    was = useRef(false),
    pull = useRef<number | null>(null);
  const page = useCallback(() => box.current?.closest<HTMLElement>(".builder"), []);

  // Opening moves the keyboard into the mix; closing hands it back to the link that opens it, unless the person is already elsewhere.
  useEffect(() => {
    const el = box.current;
    if (!el || was.current === open) return;
    was.current = open;
    if (!open) {
      const at = document.activeElement;
      if (!at || at === document.body || el.contains(at))
        (
          page()?.querySelector<HTMLElement>("#rankings .builder-change") ??
          page()?.querySelector<HTMLElement>("#rankings .mix-menu-trigger")
        )?.focus({ preventScroll: true });
      return;
    }
    el.focus({ preventScroll: true });
    if (wide) return;
    // The ranking re-sorts while you drag, so a sheet that would cover it brings it to the top of the window.
    const frame = requestAnimationFrame(() => {
      const list = page()?.querySelector<HTMLElement>(".cl-list");
      if (!list) return;
      const top = list.getBoundingClientRect().top;
      if (top + 200 > window.innerHeight - el.offsetHeight)
        window.scrollBy({
          top: top - 8,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, wide, page]);

  useLayoutEffect(() => {
    setBeside(open && wide);
    return () => setBeside(false);
  }, [open, wide]);
  // The mix and pinned chart settings share the right side: the one opened last has it.
  useEffect(() => {
    if (!open || !wide) return;
    unpinSettings();
    return onPinned(() => close(false));
  }, [open, wide, close]);

  // The drawer starts where the header ends, wherever that is (anything above the header pushes it down until it scrolls away).
  useLayoutEffect(() => {
    const el = box.current,
      header = page()?.querySelector<HTMLElement>(".builder-header");
    if (!el || !header || !open || !wide) return;
    const place = () =>
      el.style.setProperty("--cl-top", `${Math.max(0, Math.round(header.getBoundingClientRect().bottom))}px`);
    place();
    const size = new ResizeObserver(place);
    size.observe(document.body);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      size.disconnect();
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [open, wide, page]);

  // Escape closes the mix from anywhere on the page. What is open over it is noted before any handler closes it, so one press closes one thing.
  useEffect(() => {
    if (!open) return;
    let taken = false,
      idle = false;
    const note = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target instanceof Element ? e.target : null,
        inside = !!t && !!box.current?.contains(t);
      const search = t instanceof HTMLInputElement && t.type === "search" ? t : null;
      taken =
        !!document.querySelector(ABOVE_MIX) ||
        !!t?.closest(".ask") ||
        !!search?.value ||
        (!inside && !!document.querySelector('.cs-desc[data-open="true"]'));
      // The editor's own empty search box claims the key with nothing left to dismiss.
      idle = !!search && inside;
    };
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !taken && (!e.defaultPrevented || idle)) close(false);
    };
    window.addEventListener("keydown", note, true);
    window.addEventListener("keydown", dismiss);
    return () => {
      window.removeEventListener("keydown", note, true);
      window.removeEventListener("keydown", dismiss);
    };
  }, [open, close]);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = e.target as Element,
      head = box.current?.firstElementChild;
    if (!open || wide || !head?.contains(t) || t.closest("button, a")) return;
    pull.current = e.clientY;
    box.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pull.current != null) box.current!.style.translate = `0 ${Math.max(0, e.clientY - pull.current)}px`;
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pull.current == null) return;
    const far = e.type === "pointerup" && e.clientY - pull.current > PULL;
    pull.current = null;
    box.current!.style.translate = "";
    if (far) close(false);
  };

  return (
    <div
      ref={box}
      id="mix"
      tabIndex={open ? -1 : undefined}
      role={open ? (wide ? "complementary" : "dialog") : undefined}
      aria-label={open ? (wide ? "Index controls" : "Your mix") : undefined}
      className={!open ? "contents" : wide ? "cl-mix cl-drawer" : "cl-mix cl-sheet"}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <MixEditor b={b} closeButton />
    </div>
  );
}

/** One already-scored ranking per visit to the editor. Never swap the live mix or its undo history. */
export function useMixComparison(open: boolean, snapshot: Snapshot, result: IndexResult) {
  const [start, setStart] = useState<{ snapshot: Snapshot; result: IndexResult } | null>(null);
  const [held, setHeld] = useState<string | number | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  if (open ? start?.snapshot !== snapshot || start.result.config.id !== result.config.id : start !== null) {
    setStart(open ? { snapshot, result } : null);
    setHeld(null);
  }
  const enabled = !!start?.result.ranked.length && start.result.config.weights !== result.config.weights;
  if (!enabled && held !== null) setHeld(null);

  useEffect(() => {
    if (!enabled) return;
    const stop = new AbortController(),
      options = { signal: stop.signal };
    const release = () => setHeld(null);
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        const target = e.target;
        if (
          target !== button.current &&
          target !== document.body &&
          !(target instanceof Element && target.matches('#mix, #mix input[type="range"]'))
        )
          return;
        if (e.key !== " " && !(target === button.current && e.key === "Enter")) return;
        if (document.querySelector(ABOVE_MIX)) return;
        e.preventDefault();
        if (!e.repeat) setHeld((input) => input ?? e.key);
      },
      options,
    );
    window.addEventListener("keyup", (e) => setHeld((input) => (input === e.key ? null : input)), {
      ...options,
      capture: true,
    });
    window.addEventListener("blur", release, options);
    document.addEventListener("visibilitychange", release, options);
    return () => stop.abort();
  }, [enabled]);

  const original = held !== null ? start?.result : undefined;
  const control = (
    <button
      ref={button}
      type="button"
      className="mix-compare"
      disabled={!enabled}
      aria-pressed={!!original}
      aria-label="Hold to compare with the starting ranking"
      aria-keyshortcuts="Space"
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary || held !== null) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setHeld(e.pointerId);
      }}
      onLostPointerCapture={(e) => setHeld((input) => (input === e.pointerId ? null : input))}
      onContextMenu={(e) => e.preventDefault()}
    >
      {original ? "Showing starting ranking" : "Hold to compare"}
      <kbd>Space</kbd>
    </button>
  );
  return { original, control };
}
