"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import type { EChartsOption } from "echarts";
import type { ECharts } from "echarts/core";
import {
  CONTAIN_AXIS_LABELS,
  dimColor,
  markColor,
  markLabel,
  useChartPalette,
  useEChart,
} from "@/components/chart/echarts";
import { leaderLine } from "@/components/chart/scatter-option";
import type { SubsidySeller } from "@/lib/model-availability";
import { marketLines, marketPoints, pointId } from "@/lib/plan-market";
import { times, type Hit } from "@/lib/plan-subsidies";
import { fee } from "@/lib/plan-text";

type At = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };
type Placed = At & { align: "left" | "right" };
/** The plot's edges in canvas pixels, and the 1x line's own label, which names must keep clear of. */
type Plot = { left: number; right: number; top: number; bottom: number; parity?: Box };
/** How close the pointer must be to a mark: a fingertip gets a 44px target. */
const REACH = { mouse: 18, touch: 22 };
const CARD = { w: 300, h: 112 };
/** Where a name may sit, as rows above or below its dot: beside it, then one and two rows away. */
const NAME_ROWS = [0, -13, 13, -26, 26];
/** ECharts measures names in a fallback font narrower than the web font, so each name keeps this much more room than measured. */
const NAME_ROOM = 1.22;
/** Characters a tier's name may run to and still be printed beside its dot: past that the card names it. */
const LONG_NAME = 20;
const HEIGHT = 520;
const PARITY = "API price";
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/**
 * Names beside their own dots or not at all. The site's `scatterLabelLayout` finds every name a slot, however far, and joins it with a leader:
 * right for thirty models, but sixty plans in one band sent names across the plot. This keeps its order of preference (right, then left,
 * nearest row first; clear of other names, every mark, the axis labels and the 1x line's label) and stops two rows out. An unplaced name is left to the card.
 */
function nearLabels(
  width: () => number | undefined,
  named: boolean[],
  dots: () => At[] | undefined,
  plot: () => Plot | undefined,
  font: number,
  heard: (index: number, to: Placed | null) => void,
) {
  let seen = new Set<number>(),
    taken: Box[] = [];
  return (p: { dataIndex?: number; rect: Box; labelRect: Box }) => {
    const i = p.dataIndex ?? -1,
      w = width(),
      r = p.labelRect,
      edge = plot();
    // ECharts may walk the marks again after an update: a repeated index starts a new pass.
    if (!seen.size || seen.has(i)) {
      seen = new Set();
      taken = edge?.parity ? [edge.parity] : [];
    }
    seen.add(i);
    // A name shown only under the pointer keeps the default place, turned inward at the right edge.
    if (!named[i]) {
      heard(i, null);
      return w && r.x + r.width * NAME_ROOM > w - 4
        ? { hideOverlap: true, x: p.rect.x - 7, align: "right" as const }
        : { hideOverlap: true };
    }
    const tw = r.width * NAME_ROOM,
      th = Math.max(r.height, font * 1.13),
      cy = p.rect.y + p.rect.height / 2,
      cx = p.rect.x + p.rect.width / 2;
    const others = (dots() ?? []).filter(
      (d) => Number.isFinite(d.x) && Number.isFinite(d.y) && Math.hypot(d.x - cx, d.y - cy) > 4,
    );
    for (const dy of NAME_ROWS)
      for (const right of [true, false]) {
        const x = right ? p.rect.x + p.rect.width + 7 : p.rect.x - 7,
          y = cy + dy,
          box = { x: (right ? x : x - tw) - 3, y: y - th / 2 - 2, width: tw + 6, height: th + 4 };
        // Inside the plot on the left (the y axis's labels sit there) and on the canvas on the right, where the grid keeps room for edge names.
        if (
          box.x < (edge?.left ?? 4) ||
          (w && box.x + box.width > w - 4) ||
          box.y < (edge ? edge.top - 6 : 24) ||
          (edge && box.y + box.height > edge.bottom)
        )
          continue;
        if (taken.some((b) => overlaps(box, b))) continue;
        if (
          others.some(
            (d) => d.x + 4 > box.x && d.x - 4 < box.x + box.width && d.y + 4 > box.y && d.y - 4 < box.y + box.height,
          )
        )
          continue;
        taken.push(box);
        heard(i, { x, y, align: right ? "left" : "right" });
        return {
          x,
          y,
          align: right ? ("left" as const) : ("right" as const),
          verticalAlign: "middle" as const,
          hideOverlap: false,
        };
      }
    heard(i, null);
    return { x: -10000, y: -10000, hideOverlap: true };
  };
}
/** Log ticks at 1, 2 and 5 of each decade (every decade only, when `dense` is off). */
function ticks(lo: number, hi: number, dense: boolean) {
  const out: number[] = [];
  for (let k = Math.floor(Math.log10(lo)); k <= Math.ceil(Math.log10(hi)); k++)
    for (const m of dense ? [1, 2, 5] : [1]) {
      const v = +(m * 10 ** k).toPrecision(6);
      if (v >= lo && v <= hi) out.push(v);
    }
  return out;
}

/**
 * Every plan on sale above the /subsidies list: monthly price against API value per dollar, both on log scales, a company's tiers joined
 * in price order, drawn the way the site's scatters are (lab colors, names beside their dots, a card in an empty corner for the mark under
 * the pointer). A point opens its row in the list; the list's search recedes the points it does not match. The plot is one tab stop:
 * arrow keys move between plans, Enter opens one.
 */
export function PlanMarket({
  sellers,
  labColors,
  scores,
  hits,
  onPick,
}: {
  sellers: SubsidySeller[];
  labColors: Record<string, string | undefined>;
  scores: Record<string, number>;
  hits: Hit[] | null;
  onPick: (seller: string, plan: string) => void;
}) {
  const pal = useChartPalette();
  // Intelligence (the default): each plan at its best model's score on the site's default index. Price: at its monthly fee.
  const [byScore, setByScore] = useState(true);
  const all = useMemo(
    () => marketPoints(sellers, new Set(Object.keys(labColors)), scores),
    [sellers, labColors, scores],
  );
  const points = useMemo(
    () =>
      all.flatMap((p) => {
        const x = byScore ? p.score : p.fee;
        return x != null ? [{ ...p, x }] : [];
      }),
    [all, byScore],
  );
  const names = useMemo(() => new Map(sellers.map((s) => [s.id, s.name])), [sellers]),
    byId = useMemo(() => new Map(points.map((p) => [p.id, p])), [points]);
  const lines = useMemo(() => marketLines(points), [points]);
  const bright = useMemo(
    () => (hits ? new Set(hits.flatMap((h) => h.plans.map((p) => pointId(h.s.id, p.plan)))) : null),
    [hits],
  );
  const wrap = useRef<HTMLDivElement>(null),
    handle = useRef<ECharts | null>(null),
    labelAt = useRef(new Map<string, Placed>()),
    touch = useRef(false);
  const [width, setWidth] = useState(0),
    [ready, setReady] = useState(0),
    [pos, setPos] = useState<Map<string, At>>(new Map());
  const [hover, setHover] = useState<string | null>(null),
    [focus, setFocus] = useState<string | null>(null),
    [pinned, setPinned] = useState<string | null>(null),
    [rover, setRover] = useState<string | null>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrow = width > 0 && width < 560;
  const lit = useCallback((id: string) => !bright || bright.has(id), [bright]);
  // Receded points first so they draw underneath, then each company's row plan, then its other tiers, the most generous first.
  const ordered = useMemo(
    () =>
      [...points].sort(
        (a, b) => Number(lit(a.id)) - Number(lit(b.id)) || Number(b.first) - Number(a.first) || b.multiple - a.multiple,
      ),
    [points, lit],
  );
  const ext = useMemo(() => {
    const span = (v: number[]) => [Math.min(...v) / 1.4, Math.max(...v) * 1.4] as const,
      [yLo, yHi] = span(points.map((p) => p.multiple)),
      xs = points.map((p) => p.x);
    // Scores sit on a linear scale, padded to whole fives.
    const [xLo, xHi] = byScore
      ? [
          Math.max(0, Math.floor((Math.min(...xs) - 2) / 5) * 5),
          Math.min(100, Math.ceil((Math.max(...xs) + 2) / 5) * 5),
        ]
      : span(xs);
    return { xLo, xHi, yLo, yHi };
  }, [points, byScore]);
  const font = narrow ? 10.5 : 11.5;
  const px = useCallback((c: ECharts, x: number, y: number) => {
    const [a, b] = c.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [x, y]) as number[];
    return { x: a, y: b };
  }, []);
  const dots = useCallback(() => {
    const c = handle.current;
    if (!c) return undefined;
    try {
      return ordered.map((p) => px(c, p.x, p.multiple));
    } catch {
      return undefined;
    }
  }, [ordered, px]);
  const plot = useCallback((): Plot | undefined => {
    const c = handle.current;
    if (!c) return undefined;
    try {
      const lo = px(c, ext.xLo, ext.yLo),
        hi = px(c, ext.xHi, ext.yHi),
        one = ext.yLo < 1 ? px(c, ext.xHi, 1) : undefined;
      return {
        left: lo.x,
        right: hi.x,
        top: hi.y,
        bottom: lo.y,
        ...(one ? { parity: { x: one.x - 60, y: one.y - 1, width: 62, height: 17 } } : {}),
      };
    } catch {
      return undefined;
    }
  }, [ext, px]);
  // A phone names each company once; a search names what it found. A long tier name is left to the card: its company is already named on its line.
  const named = useMemo(
    () => ordered.map((p) => lit(p.id) && (!!bright || p.first || (!narrow && p.plan.length <= LONG_NAME))),
    [ordered, lit, narrow, bright],
  );
  const plotW = useCallback(() => width || undefined, [width]);
  const onLabel = useCallback(
    (i: number, to: Placed | null) => {
      const id = ordered[i]?.id;
      if (!id) return;
      if (to) labelAt.current.set(id, to);
      else labelAt.current.delete(id);
    },
    [ordered],
  );
  const layout = useMemo(
    // eslint-disable-next-line react-hooks/refs -- the layout reads the chart when ECharts runs it, never during render (as in ScoreScatter)
    () => nearLabels(plotW, named, dots, plot, font, onLabel),
    [plotW, named, dots, plot, font, onLabel],
  );

  const option = useMemo<EChartsOption>(() => {
    const colorOf = (lab: string | null) => markColor(lab ? labColors[lab] : undefined, pal, lab ?? undefined);
    const data = ordered.map((p, i) => {
      const c = colorOf(p.lab),
        on = lit(p.id);
      return {
        id: p.id,
        name: p.plan,
        value: [p.x, p.multiple],
        symbolSize: on ? 9 : 6,
        label: { show: named[i] },
        itemStyle: on
          ? { color: c, borderColor: pal.bg, borderWidth: 1.5, opacity: 1 }
          : { color: dimColor(c, pal), borderColor: pal.bg, borderWidth: 1, opacity: pal.dark ? 0.55 : 0.6 },
      };
    });
    const { xLo, xHi, yLo, yHi } = ext,
      yTicks = ticks(yLo, yHi, true),
      xTicks = ticks(xLo, xHi, !narrow),
      at = new Map(points.map((p) => [p.id, p]));
    const name = { color: pal.grey, fontSize: 11 };
    return {
      grid: {
        left: narrow ? 40 : 52,
        right: narrow ? 14 : 96,
        top: 30,
        bottom: narrow ? 40 : 44,
        ...CONTAIN_AXIS_LABELS,
      },
      xAxis: (byScore
        ? {
            type: "value",
            name: "Best model's index score",
            nameLocation: "end",
            nameGap: 8,
            nameTextStyle: { ...name, align: "right", verticalAlign: "top", padding: [26, 0, 0, 0] },
            min: xLo,
            max: xHi,
            interval: xHi - xLo > 30 ? 10 : 5,
            axisLabel: { hideOverlap: true },
          }
        : {
            type: "log",
            name: "Monthly price",
            nameLocation: "end",
            nameGap: 8,
            nameTextStyle: { ...name, align: "right", verticalAlign: "top", padding: [26, 0, 0, 0] },
            min: xLo,
            max: xHi,
            axisLabel: { formatter: (v: number) => `$${v}`, customValues: xTicks, hideOverlap: true },
            axisTick: { customValues: xTicks },
          }) as EChartsOption["xAxis"],
      yAxis: {
        type: "log",
        name: "API value per dollar",
        nameTextStyle: { ...name, align: "left", padding: [0, 0, 0, narrow ? -30 : -42] },
        min: yLo,
        max: yHi,
        axisLabel: { formatter: (v: number) => `${v}x`, customValues: yTicks },
        axisTick: { customValues: yTicks },
      } as EChartsOption["yAxis"],
      tooltip: { show: false },
      series: [
        ...lines.map((l) => {
          const on = l.marks.some(lit),
            c = colorOf(l.lab);
          return {
            type: "line" as const,
            id: `line-${l.id}`,
            data: l.marks.flatMap((id) => {
              const p = at.get(id);
              return p ? [[p.x, p.multiple]] : [];
            }),
            showSymbol: false,
            silent: true,
            z: 1,
            animationDuration: 500,
            lineStyle: { color: on ? c : dimColor(c, pal), width: 1, opacity: !on ? 0.3 : pal.dark ? 0.5 : 0.4 },
          };
        }),
        {
          type: "scatter",
          id: "marks",
          z: 5,
          silent: true,
          data,
          clip: true,
          universalTransition: { enabled: false },
          label: { ...markLabel(pal), fontSize: font },
          labelLayout: layout,
          emphasis: { scale: 1.45, label: { show: true, fontWeight: 600, formatter: "{b}" } },
          // A two-point line: ECharts drops a lone { yAxis } mark line on a log axis.
          ...(yLo < 1
            ? {
                markLine: {
                  silent: true,
                  symbol: "none",
                  z: 0,
                  animation: false,
                  lineStyle: { color: pal.grey, type: "dashed", width: 1, opacity: 0.8 },
                  label: {
                    show: true,
                    position: "insideEndBottom",
                    formatter: PARITY,
                    color: pal.grey,
                    fontSize: 10.5,
                  },
                  data: [
                    [
                      { xAxis: xLo, yAxis: 1 },
                      { xAxis: xHi, yAxis: 1 },
                    ],
                  ],
                },
              }
            : {}),
          animationDurationUpdate: 350,
          animationEasingUpdate: "cubicOut",
        },
      ],
    };
  }, [points, ordered, named, layout, font, lines, labColors, pal, narrow, lit, ext, byScore]);
  const { ref } = useEChart(option, [option], (c) => {
    handle.current = c;
    setReady((n) => n + 1);
  });

  // Where each point landed, for the pointer and the keyboard, and a thin leader from each name that sits away from its dot.
  useEffect(() => {
    const c = handle.current;
    if (!c) return;
    labelAt.current.clear();
    let frame = 0,
      last = "";
    const draw = () => {
      const at = new Map<string, At>();
      for (const p of points) {
        try {
          const q = px(c, p.x, p.multiple);
          if (Number.isFinite(q.x) && Number.isFinite(q.y)) at.set(p.id, { x: Math.round(q.x), y: Math.round(q.y) });
        } catch {
          /* not laid out yet */
        }
      }
      const leaders = [...labelAt.current].flatMap(([id, to]) => {
        const p = at.get(id),
          line = p && leaderLine([p.x, p.y], to, pal.grey);
        return line ? [line] : [];
      });
      const key = JSON.stringify([[...at], leaders]);
      if (key === last) return;
      last = key;
      setPos(at);
      c.setOption(
        {
          graphic: [{ id: "leaders", $action: "replace", type: "group", silent: true, z: 3, children: leaders }],
        } as EChartsOption,
        { replaceMerge: ["graphic"] },
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    c.on("finished", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      c.off("finished", schedule);
    };
  }, [ready, points, pal, option, px]);

  const pickable = useMemo(
    () =>
      points
        .filter((p) => lit(p.id))
        .sort((a, b) => a.x - b.x || b.multiple - a.multiple)
        .map((p) => p.id),
    [points, lit],
  );
  const active = [hover, focus, pinned].find((id) => id && pickable.includes(id)) ?? null;
  useEffect(() => {
    const c = handle.current;
    if (!c) return;
    c.dispatchAction({ type: "downplay", seriesId: "marks" });
    const i = active ? ordered.findIndex((p) => p.id === active) : -1;
    if (i >= 0) c.dispatchAction({ type: "highlight", seriesId: "marks", dataIndex: i });
  }, [active, ordered, ready, option]);

  const pick = (id: string) => {
    const p = byId.get(id);
    if (p) onPick(p.seller, p.plan);
  };
  const nearest = (e: { clientX: number; clientY: number }, reach: number) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return null;
    let best: string | null = null,
      d0 = reach;
    for (const id of pickable) {
      const p = pos.get(id);
      if (!p) continue;
      const d = Math.hypot(p.x - (e.clientX - box.left), p.y - (e.clientY - box.top));
      if (d < d0) {
        best = id;
        d0 = d;
      }
    }
    return best;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "touch") setHover(nearest(e, REACH.mouse));
  };
  // A mouse click opens the plan; a finger reads the card first and opens on the second tap.
  const click = (e: MouseEvent) => {
    const id = nearest(e, touch.current ? REACH.touch : REACH.mouse);
    if (!id) return setPinned(null);
    if (touch.current && pinned !== id) return setPinned(id);
    pick(id);
  };
  const keys = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = pickable.indexOf(e.currentTarget.dataset.mark ?? ""),
      to =
        e.key === "ArrowRight" || e.key === "ArrowDown"
          ? i + 1
          : e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? i - 1
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? pickable.length - 1
                : null;
    if (to == null || i < 0) return;
    e.preventDefault();
    const next = pickable[Math.max(0, Math.min(pickable.length - 1, to))];
    setRover(next);
    wrap.current?.querySelector<HTMLElement>(`[data-mark="${CSS.escape(next)}"]`)?.focus();
  };
  if (!points.length) return null;
  const describe = (id: string) => {
    const p = byId.get(id)!;
    return `${p.plan}, ${names.get(p.seller) ?? p.seller}, ${fee(p.fee)} a month, ${times(p.multiple)} across ${p.models} ${p.models === 1 ? "model" : "models"}`;
  };
  const tab = rover && pickable.includes(rover) ? rover : pickable[0];
  const spot = active ? pos.get(active) : undefined,
    card = active ? byId.get(active) : undefined;
  // The card rests top left unless its own point sits there.
  const inCorner = !!spot && spot.x < Math.min(CARD.w + 72, width - 12) && spot.y < CARD.h + 44;
  return (
    <section className="sub-market">
      <div className="flex justify-end mb-1">
        <div className="seg" role="group" aria-label="Chart plans against">
          {(
            [
              ["Intelligence", true],
              ["Price", false],
            ] as const
          ).map(([label, on]) => (
            <button
              key={label}
              type="button"
              className="!px-3 min-h-[36px] max-sm:min-h-[44px] text-[13px]"
              aria-pressed={byScore === on}
              onClick={() => {
                setByScore(on);
                setPinned(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={wrap}
        className="relative max-sm:-mx-4"
        role="group"
        style={{ height: HEIGHT, cursor: hover ? "pointer" : undefined }}
        onPointerDown={(e) => {
          touch.current = e.pointerType === "touch";
        }}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onClick={click}
        onKeyDown={(e) => {
          if (e.key === "Escape") setPinned(null);
        }}
        aria-label={`${points.length} plans on sale from ${new Set(points.map((p) => p.seller)).size} companies, by ${byScore ? "their best model's score on the default index" : "monthly price"} and API value per dollar${byScore ? ", on a log scale" : ", both on log scales"}. A plan's figure is its median in the list. Arrow keys move between plans, Enter opens a plan in the list.`}
      >
        <div
          ref={ref}
          aria-hidden="true"
          style={{ width: "100%", height: "100%", overflow: "hidden", position: "relative" }}
        />
        {pickable.map((id) => {
          const p = pos.get(id);
          return (
            p && (
              <button
                key={id}
                type="button"
                data-mark={id}
                className="sub-mark"
                tabIndex={id === tab ? 0 : -1}
                aria-label={describe(id)}
                style={{ left: p.x, top: p.y }}
                onFocus={() => {
                  setFocus(id);
                  setRover(id);
                }}
                onBlur={() => setFocus(null)}
                onKeyDown={keys}
                onClick={(e) => {
                  e.stopPropagation();
                  pick(id);
                }}
              />
            )
          );
        })}
        {card && (
          <div
            aria-hidden="true"
            className={`absolute z-10 w-[min(300px,calc(100%-24px))] rounded-[4px] border text-[12px] leading-[1.45] pointer-events-none ${inCorner ? "right-3 bottom-12" : "left-[60px] top-9 max-sm:left-3"}`}
            style={{ background: pal.tipBg, borderColor: pal.tipBorder, color: pal.ink }}
          >
            <div className="px-3 pt-2.5 pb-2">
              <span className="font-semibold">{card.plan}</span>{" "}
              <span style={{ color: pal.grey }}>{names.get(card.seller)}</span>
            </div>
            <div className="grid grid-cols-3 border-t" style={{ borderColor: pal.hair }}>
              {[
                [fee(card.fee), "a month"],
                [times(card.multiple), "median"],
                byScore && card.score != null
                  ? ([card.score.toFixed(1), "best score"] as const)
                  : ([String(card.models), card.models === 1 ? "model" : "models"] as const),
              ].map(([big, small], i) => (
                <div
                  key={small}
                  className="px-3 py-1.5"
                  style={i ? { borderLeft: `1px solid ${pal.hair}` } : undefined}
                >
                  <div className="font-mono text-[14px] leading-tight whitespace-nowrap">{big}</div>
                  <div className="truncate" style={{ color: pal.grey, fontSize: 10.5 }}>
                    {small}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
