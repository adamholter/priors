"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { ECharts } from "echarts";
import {
  IconExternalLink,
  IconFocus2,
  IconMinus,
  IconStar,
  IconStarFilled,
  IconX,
  IconZoomIn,
} from "@tabler/icons-react";
import { useMedia } from "@/components/builder-size";
import { chartLabel, modelLabel } from "@/lib/metrics";
import type { ChartPalette } from "../theme-tokens";
import type { Rect, ZoomScale } from "../chart-zoom";
import { pixelBoxToDomain } from "../chart-zoom";
import type { useChartZoom } from "../ChartZoom";
import type { useChartVisibility } from "../ChartContextMenu";
import { useKeyLabs } from "../ChartKey";
import { isHighlighted, togglePoint, type HighlightState } from "../highlight";
import { featuredPoints, type ScatterPoint } from "../scatter-option";
import { STAR_CAP } from "../star-menu";
import {
  FIRST_TAP_REACH,
  HOLD_MS,
  TAP_REACH,
  boundsOf,
  grabCorner,
  intent,
  isHome,
  nearest,
  pinchBox,
  pxBox,
  type Pt,
} from "./touch-math";
import "./touch.css";

/**
 * A scatter chart under a finger (any screen whose main pointer is one). A clear layer over the plot takes every touch, so nothing on the chart reacts to a page scroll:
 * up and down belongs to the page, sideways (or any direction after a short hold) draws a box, a tap reads the nearest dot, and two
 * fingers move the axes. What was picked is described in a bar at the bottom of the screen, never over the plot.
 */
type Selection = { points: ScatterPoint[]; band?: { a: Pt; b: Pt }; labId?: string };
type Args = {
  handle: RefObject<ECharts | null>;
  host: RefObject<HTMLDivElement | null>;
  scale: ZoomScale;
  bare?: boolean;
  pal: ChartPalette;
  /** The dots on screen. */ shown: ScatterPoint[];
  zoom: ReturnType<typeof useChartZoom>;
  visibility: ReturnType<typeof useChartVisibility>;
  hl: HighlightState | null;
  expand: { expanded: boolean; close: () => void };
  pinned: ScatterPoint | null;
  onPin: (p: ScatterPoint | null) => void;
  /** Changes when the plot is laid out again: a box drawn on the old one means nothing. */ layout: string;
  formatX: (v: number) => string;
};

const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not every phone */
  }
};
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const modelIds = (pts: ScatterPoint[]) => [...new Set(pts.map((p) => p.r.model.id))];
const namesOf = (pts: ScatterPoint[]) => [
  ...new Map([...pts].sort((a, b) => b.r.score - a.r.score).map((p) => [p.r.model.id, modelLabel(p.r)])).values(),
];

export function useTouchChart(a: Args) {
  const on = useMedia("(pointer: coarse)") && !a.bare;
  const [sel, setSel] = useState<Selection | null>(null),
    [draw, setDraw] = useState<Selection | null>(null);
  const [armed, setArmed] = useState<Pt | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  // Full screen has no page to scroll, so a drag in any direction draws (`free`).
  const { expanded } = a.expand,
    free = expanded;
  const clear = () => {
    setSel(null);
    setDraw(null);
  };

  // A box is drawn in pixels: when the chart is laid out again its models stay picked, ringed instead of boxed.
  const [seen, setSeen] = useState(a.layout);
  if (seen !== a.layout) {
    setSeen(a.layout);
    if (draw) setDraw(null);
    if (sel) {
      const on = new Set(a.shown.map((p) => p.r.variant.id)),
        points = sel.points.filter((p) => on.has(p.r.variant.id));
      setSel(points.length ? { points, labId: sel.labId } : null);
    }
  }

  const px = (p: ScatterPoint): Pt | null => {
    const c = a.handle.current;
    if (!c || c.isDisposed()) return null;
    try {
      const [x, y] = c.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[];
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    } catch {
      return null;
    }
  };
  const inside = (p: Pt, q: Pt, grid: Rect): ScatterPoint[] => {
    const b = pxBox(p, q, grid);
    return a.shown.filter((pt) => {
      const at = px(pt);
      return !!at && at.x >= b.x0 && at.x <= b.x1 && at.y >= b.y0 && at.y <= b.y1;
    });
  };
  const tap = (p: Pt) => {
    const i = nearest(p, a.shown.map(px), sel || a.pinned ? TAP_REACH : FIRST_TAP_REACH),
      hit = i < 0 ? null : a.shown[i];
    if (sel) {
      clear();
      if (!hit) return;
    }
    if (hit) buzz(6);
    a.onPin(hit && hit.r.variant.id !== a.pinned?.r.variant.id ? hit : null);
  };
  const act = useRef({ tap, inside, sel, free, args: a });
  useLayoutEffect(() => {
    act.current = { tap, inside, sel, free, args: a };
  });

  useEffect(() => {
    const el = surface.current;
    if (!on || !el) return;
    const fingers = new Map<number, { at: Pt; from: Pt }>();
    let doing: "press" | "box" | "pinch" | "done" | null = null,
      ready = false,
      timer = 0,
      raf = 0,
      last = 0,
      seenIds = "",
      lastTap = { t: 0, x: 0, y: 0 };
    let start: { from: Pt; grid: Rect } | null = null,
      two: {
        from: [Pt, Pt];
        grip: NonNullable<ReturnType<Args["zoom"]["pinch"]["start"]>>;
        box: ReturnType<typeof pinchBox>;
      } | null = null;
    const local = (e: PointerEvent): Pt => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pair = (): [Pt, Pt] => {
      const [p, q] = [...fingers.values()];
      return [p.at, q.at];
    };
    const end = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      raf = 0;
      doing = null;
      ready = false;
      start = null;
      setArmed(null);
    };
    const paint = (to: Pt) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!start) return;
        const points = act.current.inside(start.from, to, start.grid),
          ids = points.map((p) => p.r.variant.id).join();
        // A tick in the hand each time the box takes in or lets go of a model.
        if (ids !== seenIds && performance.now() - last > 40) {
          last = performance.now();
          buzz(3);
        }
        seenIds = ids;
        setDraw({ points, band: { a: start.from, b: to } });
      });
    };
    const box = (from: Pt) => {
      setArmed(null);
      setSel(null);
      act.current.args.onPin(null);
      start = { from, grid: start!.grid };
      doing = "box";
      seenIds = "";
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const p = local(e),
        now = act.current;
      fingers.set(e.pointerId, { at: p, from: p });
      if (fingers.size === 2 && doing !== "box" && doing !== "pinch") {
        end();
        const grip = now.args.zoom.pinch.start();
        if (!grip) return;
        two = { from: pair(), grip, box: { x: grip.frame.x, y: grip.frame.y } };
        doing = "pinch";
        setSel(null);
        now.args.onPin(null);
        return;
      }
      if (fingers.size > 1) return;
      const frame = now.args.zoom.frame();
      if (!frame) return;
      doing = "press";
      start = { from: p, grid: frame.grid };
      // A corner of the finished box moves that corner.
      const band = now.sel?.band,
        held = band && grabCorner(p, pxBox(band.a, band.b, frame.grid));
      if (held) {
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* gone */
        }
        box(held);
        ready = true;
        paint(p);
        return;
      }
      timer = window.setTimeout(() => {
        if (doing !== "press") return;
        ready = true;
        buzz(12);
        setArmed(p);
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      f.at = local(e);
      if (doing === "pinch" && two && fingers.size >= 2) {
        two.box = pinchBox(
          { x: two.grip.frame.x, y: two.grip.frame.y },
          two.from,
          pair(),
          two.grip.frame.grid,
          two.grip.home,
          act.current.args.scale,
        );
        act.current.args.zoom.pinch.move(two.box);
        return;
      }
      if (!start) return;
      if (doing === "press") {
        const what = intent(f.from, f.at, ready, act.current.free);
        if (what === "press") return;
        if (what === "scroll") {
          end();
          doing = "done";
          return;
        }
        window.clearTimeout(timer);
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* gone */
        }
        box(f.from);
      }
      if (doing === "box") paint(f.at);
    };
    const up = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      fingers.delete(e.pointerId);
      const now = act.current;
      if (doing === "pinch") {
        if (two) {
          now.args.zoom.pinch.end(isHome(two.box, two.grip.home, now.args.scale) ? null : two.box);
          two = null;
        }
        doing = fingers.size ? "done" : null;
        return;
      }
      if (doing === "box" && start) {
        const at = local(e),
          points = now.inside(start.from, at, start.grid),
          band = { a: start.from, b: at };
        end();
        setDraw(null);
        setSel(points.length ? { points, band } : null);
        return;
      }
      if (doing === "press") {
        const t = performance.now(),
          twice = t - lastTap.t < 300 && Math.hypot(f.at.x - lastTap.x, f.at.y - lastTap.y) < 24;
        end();
        lastTap = { t, x: f.at.x, y: f.at.y };
        if (twice && now.args.zoom.zoomed) {
          lastTap.t = 0;
          now.args.onPin(null);
          now.args.zoom.back();
          return;
        }
        now.tap(f.at);
        return;
      }
      if (!fingers.size) end();
    };
    const cancel = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (doing === "pinch" && two) {
        act.current.args.zoom.pinch.end(two.box);
        two = null;
      }
      setDraw(null);
      end();
      if (fingers.size) doing = "done";
    };
    // Once a hold or a box has started, the page must not scroll away under it.
    const touchmove = (e: TouchEvent) => {
      if (e.cancelable && (ready || doing === "box" || doing === "pinch")) e.preventDefault();
    };
    const menu = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    window.addEventListener("pointerup", up);
    el.addEventListener("touchmove", touchmove, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      end();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("touchmove", touchmove);
      el.removeEventListener("contextmenu", menu);
    };
  }, [on]);

  // Scrolled off the chart, or on to another one: the bar about it goes too.
  const { onPin } = a,
    open = !!(sel || a.pinned) && !expanded;
  const pin = useRef(onPin);
  useEffect(() => {
    pin.current = onPin;
  });
  useEffect(() => {
    const el = surface.current;
    if (!on || !open || !el) return;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) {
        setSel(null);
        pin.current(null);
      }
    });
    const other = (e: PointerEvent) => {
      if (e.target !== el && e.target instanceof Element && e.target.closest(".touch-surface")) {
        setSel(null);
        pin.current(null);
      }
    };
    seen.observe(el);
    document.addEventListener("pointerdown", other);
    return () => {
      seen.disconnect();
      document.removeEventListener("pointerdown", other);
    };
  }, [on, open]);
  // Android's back gesture closes the full-screen chart, or the bar, before it leaves the page.
  const closing = useRef(() => {});
  useEffect(() => {
    closing.current = () => {
      if (sel || a.pinned) {
        clear();
        a.onPin(null);
      } else if (expanded) a.expand.close();
    };
  });
  const layers = on ? (expanded ? 1 : 0) + (sel || a.pinned ? 1 : 0) : 0;
  useEffect(() => {
    const Watcher = (
      window as unknown as { CloseWatcher?: new () => { onclose: (() => void) | null; destroy: () => void } }
    ).CloseWatcher;
    if (!layers || !Watcher) return;
    const w = new Watcher();
    w.onclose = () => closing.current();
    return () => w.destroy();
  }, [layers]);

  return { surface, t: { on, free, sel, setSel, draw, armed, clear, px, args: a } };
}
export type TouchChart = ReturnType<typeof useTouchChart>["t"];
type Surface = RefObject<HTMLDivElement | null>;

/** Over the plot: the clear layer that takes the touches, the box, and rings on what it holds. */
export function TouchLayer({ t, surface }: { t: TouchChart; surface: Surface }) {
  const id = useId().replace(/\W/g, ""),
    {
      draw,
      sel,
      armed,
      args: { zoom, pal, pinned },
    } = t,
    now = draw ?? sel;
  const [grid, setGrid] = useState<Rect | null>(null),
    show = !!(now || armed);
  // The plot's own rectangle, read once something is drawn on it.
  useLayoutEffect(() => {
    if (show) {
      const g = zoom.frame()?.grid ?? null;
      requestAnimationFrame(() =>
        setGrid((cur) =>
          cur && g && cur.x === g.x && cur.y === g.y && cur.width === g.width && cur.height === g.height ? cur : g,
        ),
      );
    }
  }, [show, zoom, t.args.layout]);
  const g = grid,
    box = now?.band && g ? pxBox(now.band.a, now.band.b, g) : null;
  const dots = (now?.points ?? []).flatMap((p) => {
      const at = t.px(p);
      return at ? [{ ...at, id: p.r.variant.id }] : [];
    }),
    pin = !now && pinned ? t.px(pinned) : null;
  const n = now ? modelIds(now.points).length : 0;
  return (
    <>
      <svg className="touch-marks" width="100%" height="100%" aria-hidden="true">
        {now && g && (now.points.length > 0 || box) && (
          <>
            <mask id={id}>
              <rect width="100%" height="100%" fill="#fff" />
              {box ? (
                <rect x={box.x0} y={box.y0} width={box.x1 - box.x0} height={box.y1 - box.y0} fill="#000" />
              ) : (
                dots.map((d) => <circle key={d.id} cx={d.x} cy={d.y} r={10} fill="#000" />)
              )}
            </mask>
            <rect
              className="touch-fade"
              x={g.x}
              y={g.y - 14}
              width={g.width + 14}
              height={g.height + 14}
              fill={pal.bg}
              mask={`url(#${id})`}
            />
          </>
        )}
        {box && (
          <rect
            className="touch-box"
            x={box.x0}
            y={box.y0}
            width={Math.max(1, box.x1 - box.x0)}
            height={Math.max(1, box.y1 - box.y0)}
            rx={3}
          />
        )}
        {!box && dots.map((d) => <circle key={d.id} className="touch-ring" cx={d.x} cy={d.y} r={7.5} />)}
        {pin && <circle className="touch-ring touch-ring-pin" cx={pin.x} cy={pin.y} r={9} />}
        {box &&
          !draw &&
          (
            [
              [box.x0, box.y0],
              [box.x1, box.y0],
              [box.x0, box.y1],
              [box.x1, box.y1],
            ] as const
          ).map(([x, y]) => <circle key={`${x}-${y}`} className="touch-corner" cx={x} cy={y} r={6} />)}
      </svg>
      {armed && !draw && <i className="touch-armed" style={{ left: armed.x, top: armed.y }} aria-hidden="true" />}
      {draw && box && g && (
        <span
          className="touch-count"
          style={{ left: Math.min(g.x + g.width - 78, Math.max(g.x, box.x0)), top: Math.max(0, box.y0 - 30) }}
          aria-hidden="true"
        >
          {count(n, "model")}
        </span>
      )}
      <div ref={surface} className="touch-surface" data-free={t.free || undefined} />
    </>
  );
}

type Action = { label: string; icon: ReactNode; run: () => void; on?: boolean };
/** What can be done with the selection, or with the one dot being read. */
function useActions(t: TouchChart): Action[] {
  const { hl, visibility, zoom, shown, pinned, onPin, scale } = t.args,
    router = useRouter(),
    ic = { size: 20, stroke: 1.6, "aria-hidden": true as const };
  const sel = t.sel;
  const done = () => {
    t.clear();
    onPin(null);
  };
  if (sel) {
    const ids = modelIds(sel.points),
      set = new Set(ids),
      others = visibility.points.filter((p) => !set.has(p.r.model.id)),
      starred = !!hl && ids.every((id) => isHighlighted(hl.items, id));
    const zoomTo = () => {
      const f = zoom.frame(),
        box =
          sel.band && f
            ? pixelBoxToDomain(sel.band.a, sel.band.b, f.grid, f.x, f.y, scale)
            : boundsOf(
                sel.points.map((p) => ({ x: p.x, y: p.r.score })),
                scale,
              );
      done();
      if (box) zoom.zoomIn(box);
    };
    return [
      { label: "Zoom in", icon: <IconZoomIn {...ic} />, run: zoomTo },
      ...(others.length
        ? [
            {
              label: "Keep only",
              icon: <IconFocus2 {...ic} />,
              run: () => {
                done();
                visibility.hideMany(others, true);
              },
            },
          ]
        : []),
      {
        label: "Remove",
        icon: <IconX {...ic} />,
        run: () => {
          done();
          visibility.hideMany(sel.points, true);
        },
      },
      ...(hl
        ? [
            {
              label: starred ? "Unstar" : "Star",
              on: starred,
              icon: starred ? <IconStarFilled size={20} aria-hidden="true" /> : <IconStar {...ic} />,
              run: () =>
                hl.set(
                  starred
                    ? hl.items.filter((it) => !set.has(it.split("@")[0]))
                    : [...hl.items, ...ids.filter((id) => !isHighlighted(hl.items, id))].slice(0, STAR_CAP),
                ),
            },
          ]
        : []),
    ];
  }
  if (!pinned) return [];
  const starred = !!hl && featuredPoints(shown, hl.items).some((p) => p.r.variant.id === pinned.r.variant.id),
    efforts = shown.filter((p) => p.r.model.id === pinned.r.model.id).length;
  return [
    ...(hl
      ? [
          {
            label: starred ? "Unstar" : "Star",
            on: starred,
            icon: starred ? <IconStarFilled size={20} aria-hidden="true" /> : <IconStar {...ic} />,
            run: () => hl.set(togglePoint(hl.items, shown, pinned).slice(0, STAR_CAP)),
          },
        ]
      : []),
    ...(efforts > 1
      ? [
          {
            label: "Remove effort",
            icon: <IconMinus {...ic} />,
            run: () => {
              done();
              visibility.hide(pinned, false);
            },
          },
        ]
      : []),
    {
      label: "Remove model",
      icon: <IconX {...ic} />,
      run: () => {
        done();
        visibility.hide(pinned, true);
      },
    },
    { label: "Open model", icon: <IconExternalLink {...ic} />, run: () => router.push(`/models/${pinned.r.model.id}`) },
  ];
}
const Actions = ({ list }: { list: Action[] }) => (
  <div className="touch-acts">
    {list.map((x) => (
      <button key={x.label} type="button" data-on={x.on || undefined} onClick={x.run}>
        {x.icon}
        <span>{x.label}</span>
      </button>
    ))}
  </div>
);
const Close = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="touch-x" aria-label={label} onClick={onClick}>
    <IconX size={18} stroke={1.6} aria-hidden="true" />
  </button>
);

/** The bar at the bottom of the screen. `facts` describes the dot being read. */
export function TouchDock({ t, surface, facts }: { t: TouchChart; surface: Surface; facts: ReactNode }) {
  const list = useActions(t),
    root = useRef<HTMLDivElement>(null),
    {
      sel,
      args: { pinned },
    } = t,
    open = !!(sel || pinned);
  const what = sel ? "sel" : pinned?.r.variant.id;
  // The bar covers the bottom of the window: bring what it describes back above it, by scrolling the page, or by lifting the chart where it fills the screen.
  useEffect(() => {
    const el = root.current,
      plot = surface.current;
    if (!open || !el || !plot) return;
    const y = sel?.band ? Math.max(sel.band.a.y, sel.band.b.y) : pinned ? (t.px(pinned)?.y ?? 0) : 0,
      room = window.innerHeight - el.offsetHeight - 28;
    const full = plot.closest<HTMLElement>(".chart-expanded");
    if (!full) {
      const over = plot.getBoundingClientRect().top + y - room;
      if (over > 0) window.scrollBy({ top: over, behavior: "smooth" });
      return;
    }
    const lift = ((plot.offsetParent as HTMLElement | null)?.offsetTop ?? 0) + y - room;
    if (lift <= 0) return;
    full.style.setProperty("--lift", `${lift}px`);
    return () => {
      full.style.removeProperty("--lift");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per thing picked
  }, [open, what]);
  if (!open) return null;
  const n = sel ? modelIds(sel.points).length : 0,
    names = sel ? namesOf(sel.points) : [];
  return (
    <div ref={root} className="touch-dock" role="region" aria-label={sel ? "Selected models" : "Selected model"}>
      <div className="touch-head">
        {sel ? (
          <div className="touch-title">
            <b>{count(n, "model")}</b>
            <span>{names.join(", ")}</span>
          </div>
        ) : (
          pinned && (
            <div className="touch-title">
              <b>{chartLabel(pinned.r)}</b>
            </div>
          )
        )}
        <Close
          label="Close selection"
          onClick={() => {
            t.clear();
            t.args.onPin(null);
          }}
        />
      </div>
      {!sel && facts}
      <Actions list={list} />
    </div>
  );
}

/** The labs in one line under the plot, which slides when they run past it. A tap picks out one lab's models. */
export function TouchLabs({ t }: { t: TouchChart }) {
  const rows = useKeyLabs(),
    on = t.sel?.labId;
  if (rows.length < 2) return null;
  const pick = (id: string, labIds: string[]) => {
    if (on === id) {
      t.clear();
      return;
    }
    const points = t.args.shown.filter((p) => labIds.includes(p.r.model.labId));
    if (points.length) {
      buzz(6);
      t.args.onPin(null);
      t.setSel({ points, labId: id });
    }
  };
  return (
    <div className="touch-labs" role="group" aria-label="Labs on the chart">
      {rows.map((r) => (
        <button
          key={r.id}
          type="button"
          aria-pressed={on === r.id}
          data-dim={(!!on && on !== r.id) || undefined}
          onClick={() => pick(r.id, r.labIds)}
        >
          <i style={{ background: r.color }} aria-hidden="true" />
          {r.name}
        </button>
      ))}
    </div>
  );
}
