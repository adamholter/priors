"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { MixEditor, type BuilderModel } from "./Builder";
import "./mix-drawer.css";

/** Anything drawn over the mix that Escape closes first: while one is up, the mix stays. */
export const ABOVE_MIX = 'dialog[open], .bench-sheet, .family-menu, .mix-menu-panel, .source-pop, details[name="chart-settings"][open], .chart-share-pop, .share-options, .chart-context-menu, .star-panel, .star-sheet-root, .chart-expanded, .chart-method-pop, .account-popover, .site-search';
/** How far the sheet's title row is dragged down before letting go closes it. */
const PULL = 64;

// Whether the drawer stands beside the page. The ranking it narrows reads this to fit the window (`RankColumns`).
let beside = false;
const watching = new Set<() => void>();
const setBeside = (on: boolean) => { if (on !== beside) { beside = on; watching.forEach((f) => f()); } };
const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
export const useDrawerBeside = () => useSyncExternalStore(watch, () => beside, () => false);

/**
 * The mix beside the ranking: a drawer on the right from 1024px, a sheet over the lower window below that. It is one element either way,
 * so crossing the width keeps the editor (an open benchmark list or dialog included), and it stays mounted while closed: the calculation
 * settings hold the check for newer data. It closes with its corner button, Escape from anywhere, and on a phone a downward drag.
 */
export function MixDrawer({ b, wide }: { b: BuilderModel; wide: boolean }) {
  const open = b.mixOpen, close = b.setMixChoice;
  const box = useRef<HTMLDivElement>(null), was = useRef(false), pull = useRef<number | null>(null);
  const page = useCallback(() => box.current?.closest<HTMLElement>(".builder"), []);

  // Opening moves the keyboard into the mix; closing hands it back to the link that opens it, unless the person is already elsewhere.
  useEffect(() => {
    const el = box.current;
    if (!el || was.current === open) return;
    was.current = open;
    if (!open) {
      const at = document.activeElement;
      if (!at || at === document.body || el.contains(at)) (page()?.querySelector<HTMLElement>("#rankings .builder-change") ?? page()?.querySelector<HTMLElement>("#rankings .mix-menu-trigger"))?.focus({ preventScroll: true });
      return;
    }
    el.focus({ preventScroll: true });
    if (wide) return;
    // The ranking re-sorts while you drag, so a sheet that would cover it brings it to the top of the window.
    const frame = requestAnimationFrame(() => {
      const list = page()?.querySelector<HTMLElement>(".cl-list");
      if (!list) return;
      const top = list.getBoundingClientRect().top;
      if (top + 200 > window.innerHeight - el.offsetHeight) window.scrollBy({ top: top - 8, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, wide, page]);

  useLayoutEffect(() => { setBeside(open && wide); return () => setBeside(false); }, [open, wide]);

  // The drawer starts where the header ends, wherever that is (anything above the header pushes it down until it scrolls away).
  useLayoutEffect(() => {
    const el = box.current, header = page()?.querySelector<HTMLElement>(".builder-header");
    if (!el || !header || !open || !wide) return;
    const place = () => el.style.setProperty("--cl-top", `${Math.max(0, Math.round(header.getBoundingClientRect().bottom))}px`);
    place();
    const size = new ResizeObserver(place);
    size.observe(document.body);
    window.addEventListener("scroll", place, { passive: true }); window.addEventListener("resize", place);
    return () => { size.disconnect(); window.removeEventListener("scroll", place); window.removeEventListener("resize", place); };
  }, [open, wide, page]);

  // Escape closes the mix from anywhere on the page. What is open over it is noted before any handler closes it, so one press closes one thing.
  useEffect(() => {
    if (!open) return;
    let taken = false, idle = false;
    const note = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target instanceof Element ? e.target : null, inside = !!t && !!box.current?.contains(t);
      const search = t instanceof HTMLInputElement && t.type === "search" ? t : null;
      taken = !!document.querySelector(ABOVE_MIX) || !!t?.closest(".assistant") || !!search?.value || (!inside && !!document.querySelector('.cs-desc[data-open="true"]'));
      // The editor's own empty search box claims the key with nothing left to dismiss.
      idle = !!search && inside;
    };
    const dismiss = (e: KeyboardEvent) => { if (e.key === "Escape" && !taken && (!e.defaultPrevented || idle)) close(false); };
    window.addEventListener("keydown", note, true); window.addEventListener("keydown", dismiss);
    return () => { window.removeEventListener("keydown", note, true); window.removeEventListener("keydown", dismiss); };
  }, [open, close]);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = e.target as Element, head = box.current?.firstElementChild;
    if (!open || wide || !head?.contains(t) || t.closest("button, a")) return;
    pull.current = e.clientY;
    box.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => { if (pull.current != null) box.current!.style.translate = `0 ${Math.max(0, e.clientY - pull.current)}px`; };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pull.current == null) return;
    const far = e.type === "pointerup" && e.clientY - pull.current > PULL;
    pull.current = null;
    box.current!.style.translate = "";
    if (far) close(false);
  };

  return <div ref={box} id="mix" tabIndex={open ? -1 : undefined} role={open ? (wide ? "complementary" : "dialog") : undefined} aria-label={open ? (wide ? "Index controls" : "Your mix") : undefined}
    className={!open ? "contents" : wide ? "cl-mix cl-drawer" : "cl-mix cl-sheet"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <MixEditor b={b} closeButton />
  </div>;
}
