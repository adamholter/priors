"use client";
/** Behaviour of the lists on the ranking page: rows that keep their DOM node as they move, one row height that fits every name, and the review list's reordering. */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { dragTo, homeOf, keyStep, rowHeight, seenOrder, type ListGeometry } from "./view";

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

export function useSeenOrder(ids: string[]) {
  const [seen, setSeen] = useState(ids);
  const next = seenOrder(seen, ids);
  if (next.seen !== seen) setSeen(next.seen);
  return next.shown;
}

/** One height for every row: `base`, or the tallest element matching `selector` plus `pad`. `key` changes when rows are added or removed. */
export function useRowHeight(
  list: RefObject<HTMLElement | null>,
  selector: string,
  base: number,
  pad: number,
  key: string,
) {
  const [height, setHeight] = useState(base);
  useLayoutEffect(() => {
    const names = [...(list.current?.querySelectorAll<HTMLElement>(selector) ?? [])];
    const watch = new ResizeObserver(() =>
      setHeight(
        rowHeight(
          names.map((n) => n.offsetHeight),
          base,
          pad,
        ),
      ),
    );
    names.forEach((n) => watch.observe(n));
    return () => watch.disconnect();
  }, [list, selector, base, pad, key]);
  return height;
}

/** The review list is two columns from here; its stylesheet uses the same width. */
const TWO_COLUMNS = "(min-width: 900px)";
type Reorder = {
  order: string[];
  row: number;
  move: (id: string, to: number) => void;
  /** A reorder the visitor made and kept. */ reordered: () => void;
  cancelled: () => void;
};

/** Reordering the review list: drag with a pointer (touch only from the grip), arrow keys and buttons move, Escape puts a dragged row back. */
export function useListDrag(list: RefObject<HTMLElement | null>, props: Reorder) {
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const active = useRef<(() => void) | null>(null);
  // Leaving the list mid-drag (the search starting) keeps the order as it is.
  useEffect(() => () => active.current?.(), []);
  const columns = () => (matchMedia(TWO_COLUMNS).matches ? 2 : 1);
  function down(e: ReactPointerEvent<HTMLElement>, id: string) {
    if (e.button !== 0 || active.current || !list.current) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-nodrag]") || (e.pointerType === "touch" && !target.closest(".grip"))) return;
    e.preventDefault();
    const cols = columns(),
      g: ListGeometry = { cols, gap: cols > 1 ? 20 : 0, row: latest.current.row, width: list.current.clientWidth };
    /** The bar pinned to the bottom of the window, which the pointer scrolls before reaching. */
    const pinned = cols > 1 ? 90 : 130;
    const n = latest.current.order.length,
      from = latest.current.order.indexOf(id),
      home = homeOf(from, n, g);
    const start = { x: e.clientX, y: e.clientY, scroll: scrollY, pointer: e.pointerId, moved: false };
    let at = from;
    // Window listeners are the delivery path: reordering the row mid-drag would release a pointer capture.
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== start.pointer) return;
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
      start.moved = true;
      if (ev.clientY < 70) scrollBy(0, -12);
      else if (ev.clientY > innerHeight - 70 - pinned) scrollBy(0, 12);
      const to = dragTo(home.x + ev.clientX - start.x, home.y + ev.clientY - start.y + scrollY - start.scroll, n, g);
      setDrag({ id, x: to.x, y: to.y });
      if (to.index !== at) {
        at = to.index;
        latest.current.move(id, at);
      }
    };
    const stop = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", bail);
      removeEventListener("keydown", key);
      removeEventListener("blur", bail);
      active.current = null;
    };
    const end = (cancel: boolean) => {
      stop();
      setDrag(null);
      if (cancel) {
        if (at !== from) latest.current.move(id, from);
        latest.current.cancelled();
      } else if (at !== from) latest.current.reordered();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === start.pointer) end(false);
    };
    const bail = () => end(true);
    const key = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") end(true);
    };
    active.current = () => {
      stop();
      if (at !== from) latest.current.reordered();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", bail);
    addEventListener("keydown", key);
    addEventListener("blur", bail);
    setDrag({ id, ...home });
  }
  function nudge(id: string, by: number) {
    const { order, move, reordered } = latest.current,
      from = order.indexOf(id),
      to = Math.max(0, Math.min(order.length - 1, from + by));
    if (to !== from) {
      move(id, to);
      reordered();
    }
  }
  function keys(e: ReactKeyboardEvent, id: string) {
    const by = keyStep(e.key, latest.current.order.length, columns());
    if (by) {
      e.preventDefault();
      nudge(id, by);
    }
  }
  return { drag, down, nudge, keys };
}
