"use client";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { edgeScroll, nearestRow, rowsBetween } from "./drag-select";

/** How far the pointer moves before a press is a drag: less is a click with a shaky hand. */
const SLOP = 5;
type Paint = { ids: ReadonlySet<string>; on: boolean };

/**
 * Drag down a list of checkboxes to set many at once. Every row from the one pressed to the one under the pointer takes the
 * state a click would have given the first; rows the pointer backs out of return to what they were. The list scrolls at its
 * edges, Escape drops the drag, and `commit` runs once, on release, with only the rows that change.
 * A list as long as the page scrolls the window instead (`page`); links and buttons are left alone unless they match `grab`.
 * Rows carry `data-drag-id`. A finger scrolls the list as usual and selects only from the box itself (`data-drag-box`, `touch-action: none`).
 */
export function useDragSelect(
  isOn: (id: string) => boolean,
  commit: (ids: string[], on: boolean) => void,
  { page = false, grab = "" }: { page?: boolean; grab?: string } = {},
) {
  const [paint, setPaint] = useState<Paint | null>(null),
    stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const target = e.target as Element,
      row = target.closest<HTMLElement>("[data-drag-id]"),
      list = e.currentTarget;
    if (
      !row ||
      e.button !== 0 ||
      !e.isPrimary ||
      (target.closest("button, a") && !(grab && target.closest(grab))) ||
      (e.pointerType === "touch" && !target.closest("[data-drag-box]"))
    )
      return;
    stop.current?.();
    let rows: HTMLElement[] = [],
      ids: string[] = [],
      start = 0;
    const first = row.dataset.dragId!,
      read = () => {
        rows = [...list.querySelectorAll<HTMLElement>("[data-drag-id]")];
        ids = rows.map((r) => r.dataset.dragId!);
        start = ids.indexOf(first);
      };
    read();
    const on = !isOn(first),
      box = page ? null : scroller(list),
      from = { x: e.clientX, y: e.clientY },
      id = e.pointerId;
    let at = { ...from },
      end = -1,
      frame = 0,
      last = 0,
      part = 0;
    const bounds = () =>
      page ? { top: 0, bottom: innerHeight, left: 0, right: innerWidth } : (box ?? list).getBoundingClientRect();
    const update = () => {
      // A long page draws more rows as it scrolls.
      if (page) read();
      const b = bounds(),
        y = Math.min(b.bottom - 1, Math.max(b.top + 1, at.y)),
        next = nearestRow(
          rows.map((r) => r.getBoundingClientRect()),
          at.x,
          y,
        );
      if (next === end) return;
      end = next;
      setPaint({ ids: new Set(rowsBetween(ids, start, end)), on });
    };
    const scroll = (now: number) => {
      part += (box || page ? edgeScroll(at.y, bounds()) : 0) * Math.min(50, last ? now - last : 0);
      last = now;
      const whole = Math.trunc(part);
      if (whole) {
        part -= whole;
        if (box) box.scrollTop += whole;
        else scrollBy(0, whole);
        update();
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      at = { x: ev.clientX, y: ev.clientY };
      if (end < 0) {
        const b = bounds(),
          r = row.getBoundingClientRect(),
          left = at.y < r.top || at.y > r.bottom || at.x < r.left || at.x > r.right || at.y < b.top || at.y > b.bottom;
        if (!left || Math.hypot(at.x - from.x, at.y - from.y) < SLOP) return;
        frame = requestAnimationFrame(scroll);
      }
      update();
    };
    const done = (apply: boolean) => {
      const dragged = end >= 0,
        changed = dragged && apply ? rowsBetween(ids, start, end).filter((x) => isOn(x) !== on) : [];
      stop.current?.();
      if (!dragged) return;
      // The release also clicks whatever is under it, which would flip that row back.
      const swallow = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, true));
      if (changed.length) commit(changed, on);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === id) done(true);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === id) done(false);
    };
    // Escape drops the drag and leaves the menu open.
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && end >= 0) {
        ev.preventDefault();
        ev.stopPropagation();
        done(false);
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("keydown", key, true);
    stop.current = () => {
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      removeEventListener("keydown", key, true);
      stop.current = null;
      setPaint(null);
    };
  };

  return {
    /** What to draw: the drag's answer for the rows it covers, else the real one. */
    on: (id: string) => (paint?.ids.has(id) ? paint.on : isOn(id)),
    /** For the element that holds the rows. */
    list: { onPointerDown, "data-dragging": paint ? "" : undefined },
    /** For each row. */
    row: (id: string) => ({ "data-drag-id": id, "data-drag-over": paint?.ids.has(id) ? "" : undefined }),
  };
}

/** The nearest box around the list that scrolls, the list itself included. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let x: HTMLElement | null = el; x; x = x.parentElement)
    if (x.scrollHeight > x.clientHeight && /auto|scroll/.test(getComputedStyle(x).overflowY)) return x;
  return null;
}
