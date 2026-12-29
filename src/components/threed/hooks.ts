"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

/** An element's size, as a callback ref so it works for stages that mount after the data arrives. */
export function useSize<T extends HTMLElement>(): [
  (el: T | null) => void,
  { w: number; h: number },
  RefObject<T | null>,
] {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const el = useRef<T | null>(null),
    ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: T | null) => {
    ro.current?.disconnect();
    el.current = node;
    if (!node) return;
    ro.current = new ResizeObserver(() =>
      setSize((s) =>
        s.w === node.clientWidth && s.h === node.clientHeight ? s : { w: node.clientWidth, h: node.clientHeight },
      ),
    );
    ro.current.observe(node);
  }, []);
  return [ref, size, el];
}

let ctx: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
function widthOf(fonts: number, text: string, size: number, weight: number, mono: boolean) {
  const key = `${fonts}|${size}|${weight}|${mono}|${text}`,
    hit = widths.get(key);
  if (hit != null) return hit;
  if (typeof document === "undefined") return text.length * size * 0.58;
  ctx ??= document.createElement("canvas").getContext("2d");
  const body = getComputedStyle(document.body);
  ctx!.font = `${weight} ${size}px ${mono ? body.getPropertyValue("--font-mono") || "monospace" : body.fontFamily}`;
  const width = ctx!.measureText(text).width;
  widths.set(key, width);
  return width;
}
/** Text widths in the page's own fonts, measured again once they have loaded. */
export function useText() {
  const [fonts, setFonts] = useState(0);
  useEffect(() => {
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) setFonts(1);
    });
    return () => {
      live = false;
    };
  }, []);
  return useMemo(
    () =>
      (text: string, size = 12, weight = 500, mono = false) =>
        widthOf(fonts, text, size, weight, mono),
    [fonts],
  );
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Numbers that glide to their targets. `jump` sets them at once (while dragging, or for reduced motion). */
export function useGlide<N extends number[]>(initial: N, ms = 700) {
  const [value, setValue] = useState<N>(initial),
    [moving, setMoving] = useState(false);
  const live = useRef(initial),
    raf = useRef(0);
  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    setMoving(false);
  }, []);
  const jump = useCallback(
    (next: N) => {
      stop();
      live.current = next;
      setValue(next);
    },
    [stop],
  );
  const to = useCallback(
    (next: N) => {
      cancelAnimationFrame(raf.current);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        jump(next);
        return;
      }
      const from = live.current,
        start = performance.now();
      setMoving(true);
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / ms),
          e = ease(k);
        live.current = from.map((v, i) => v + (next[i] - v) * e) as N;
        setValue(live.current);
        if (k < 1) raf.current = requestAnimationFrame(step);
        else {
          raf.current = 0;
          setMoving(false);
        }
      };
      raf.current = requestAnimationFrame(step);
    },
    [jump, ms],
  );
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return { value, moving, to, jump, live };
}

export interface Gestures {
  onDrag?: (dx: number, dy: number, touch: boolean) => void;
  onPinch?: (ratio: number) => void;
  onTap?: (x: number, y: number) => void;
  /** Pointer position inside the element while nothing is pressed (mouse and pen), or null when it leaves. */
  onHover?: (at: { x: number; y: number } | null) => void;
}
/** One-finger drag, two-finger pinch, tap and hover on a stage, without ever leaving a hover behind on touch. */
export function useGestures(g: Gestures) {
  const live = useRef(g);
  useEffect(() => {
    live.current = g;
  });
  const pts = useRef(new Map<number, { x: number; y: number }>()),
    start = useRef<{ x: number; y: number } | null>(null),
    moved = useRef(false),
    spread = useRef(0);
  return useMemo(() => {
    const local = (e: ReactPointerEvent) => {
      const r = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const dist = () => {
      const [a, b] = [...pts.current.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const end = (e: ReactPointerEvent) => {
      pts.current.delete(e.pointerId);
      if (pts.current.size < 2) spread.current = 0;
    };
    return {
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.button > 0) return;
        pts.current.set(e.pointerId, local(e));
        if (pts.current.size === 1) {
          start.current = local(e);
          moved.current = false;
        } else {
          moved.current = true;
          spread.current = dist();
        }
      },
      onPointerMove: (e: ReactPointerEvent) => {
        // Released outside the stage before it could capture the pointer: nothing is pressed any more.
        if (e.pointerType !== "touch" && e.buttons === 0) end(e);
        const at = local(e),
          before = pts.current.get(e.pointerId);
        if (!before) {
          if (e.pointerType !== "touch") live.current.onHover?.(at);
          return;
        }
        pts.current.set(e.pointerId, at);
        if (pts.current.size >= 2) {
          const d = dist();
          if (spread.current > 0) live.current.onPinch?.(d / spread.current);
          spread.current = d;
          return;
        }
        if (
          !moved.current &&
          start.current &&
          Math.hypot(at.x - start.current.x, at.y - start.current.y) > (e.pointerType === "touch" ? 8 : 4)
        ) {
          moved.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          live.current.onHover?.(null);
        }
        if (moved.current && live.current.onDrag)
          live.current.onDrag(at.x - before.x, at.y - before.y, e.pointerType === "touch");
      },
      onPointerUp: (e: ReactPointerEvent) => {
        const tap = pts.current.size === 1 && !moved.current && pts.current.has(e.pointerId);
        end(e);
        if (tap) {
          const at = local(e);
          live.current.onTap?.(at.x, at.y);
        }
      },
      onPointerCancel: end,
      onPointerLeave: (e: ReactPointerEvent) => {
        if (e.pointerType !== "touch" && !pts.current.has(e.pointerId)) live.current.onHover?.(null);
      },
    };
  }, []);
}

/** Trackpad pinch (and ctrl/cmd + wheel) zooms the stage; a plain wheel still scrolls the page. */
export function usePinchWheel(el: RefObject<HTMLElement | null>, onZoom: (ratio: number) => void, ready: unknown) {
  const live = useRef(onZoom);
  useEffect(() => {
    live.current = onZoom;
  });
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      live.current(Math.exp(-e.deltaY * 0.008));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [el, ready]);
}

/**
 * A word typed into the browser console runs `run` and prints what it returns (`/3d`'s easter egg). It is a getter on `window`, so the
 * console's preview while typing does not fire it: Chrome and Firefox refuse a getter with side effects there.
 */
export function useConsoleWord(word: string, run: () => string) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    Object.defineProperty(window, word, { configurable: true, get: () => latest.current() });
    return () => {
      Reflect.deleteProperty(window, word);
    };
  }, [word]);
}
