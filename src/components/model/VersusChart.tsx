"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { fmtCost, secs } from "@/lib/compare-chooser";
import type { ModelCompareView } from "@/lib/model-view";
import { SideLogo, type Pair } from "./Versus";

type Axis = "cost" | "time";
interface Dot {
  id: string;
  name: string;
  score: number;
  v: number;
  side?: "a" | "b";
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const TIME_TICKS = [1, 3, 10, 30, 60, 120, 300, 600, 1200, 2400, 4800],
  COST_TICKS = [0.0001, 0.001, 0.01, 0.1, 1, 10, 100];

/** The drawn size of the plot. Its height comes from the stylesheet, so nothing moves when the drawing arrives. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null),
    [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Score against what it costs you: every ranked model faint, the Pareto line, and the two models on it by name, each over the ground it wins (what scores lower and costs more). */
export function VersusChart({ view, pair }: { view: ModelCompareView; pair: Pair }) {
  const has = (ax: Axis) =>
    [pair.a, pair.b].filter((s) => s.score != null && (ax === "cost" ? s.costUsd : s.tpt) != null).length;
  const [axis, setAxis] = useState<Axis>(has("cost") >= has("time") ? "cost" : "time"),
    [near, setNear] = useState<string | null>(null),
    [ref, { w, h: H }] = useSize();
  const raw: Dot[] = [
    ...view.options.flatMap((o): Dot[] => {
      const v = axis === "cost" ? o.cost : o.tpt;
      return o.rank == null || o.score == null || v == null || o.id === pair.a.id || o.id === pair.b.id
        ? []
        : [{ id: o.id, name: o.name, score: o.score, v }];
    }),
    ...(["a", "b"] as const).flatMap((k): Dot[] => {
      const s = pair[k],
        v = axis === "cost" ? s.costUsd : s.tpt;
      return s.score == null || v == null ? [] : [{ id: s.id, name: s.name, score: s.score, v, side: k }];
    }),
  ];
  const paid = raw.filter((d) => d.v > 0).map((d) => d.v);
  if (!paid.length || (!has("cost") && !has("time"))) return null;
  // A free model has no place on a log axis: it sits on a line of its own, left of the cheapest paid one.
  const floor = Math.min(...paid) / 3,
    free = raw.some((d) => d.v === 0),
    dots = raw.map((d) => ({ ...d, v: d.v || floor }));
  const x0 = (free ? floor : Math.min(...paid)) / 1.5,
    x1 = Math.max(...paid) * 1.5,
    y1 = Math.ceil((Math.max(...dots.map((d) => d.score)) + 4) / 10) * 10,
    y0 = Math.max(0, Math.floor((Math.min(...dots.map((d) => d.score)) - 1) / 10) * 10);
  const L = 30,
    R = 4,
    T = 24,
    B = 28,
    span = Math.log(x1 / x0) || 1;
  const X = (v: number) => L + (Math.log(v / x0) / span) * (w - L - R),
    Y = (s: number) => H - B - ((s - y0) / (y1 - y0 || 1)) * (H - T - B);
  const front: Dot[] = [];
  for (const d of [...dots].sort((p, q) => p.v - q.v || q.score - p.score))
    if (!front.length || d.score > front[front.length - 1].score) front.push(d);
  const path =
    front.map((d, i) => (i ? `H${X(d.v)}V${Y(d.score)}` : `M${X(d.v)},${Y(d.score)}`)).join("") +
    (front.length ? `H${w - R}` : "");
  const mine = dots.filter((d) => d.side),
    fmt = (d: Dot) => (d.v === floor ? "free" : axis === "cost" ? fmtCost(d.v) : secs(d.v)),
    shown = dots.find((d) => d.id === near);
  const colorOf = (d: Dot) => (d.side === "a" ? pair.colorA : pair.colorB);
  // Names go beside their marks, each in the first spot clear of both marks and of the other name; Pareto models are named where there is room.
  const taken: Box[] = mine.map((d) => ({ x: X(d.v) - 22, y: Y(d.score) - 22, w: 44, h: 44 }));
  const fit = (d: Dot, tw: number, th: number, off: number) => {
    const x = X(d.v),
      y = Y(d.score);
    return [
      [x - tw / 2, y - off - th],
      [x - off - tw, y - th / 2],
      [x + off, y - th / 2],
      [x - tw / 2, y + off],
      [x - tw, y - off - th],
      [x, y - off - th],
      [x - tw, y + off],
      [x, y + off],
    ]
      .map(([bx, by]) => ({ x: bx, y: by, w: tw, h: th }))
      .find((b) => b.x >= L && b.x + b.w <= w - 2 && b.y >= 2 && b.y + b.h <= H - B && !taken.some((t) => hits(t, b)));
  };
  taken.push(
    ...front.flatMap((d, i): Box[] => {
      const x = X(d.v),
        y = Y(d.score),
        next = front[i + 1],
        nx = next ? X(next.v) : w - R;
      return [
        { x, y: y - 2, w: nx - x, h: 4 },
        ...(next ? [{ x: nx - 2, y: Y(next.score), w: 4, h: y - Y(next.score) }] : []),
      ];
    }),
  );
  // The line joining the two, clear of the marks themselves, so neither name sits on it.
  if (mine.length === 2) {
    const [p, q] = mine.map((d) => [X(d.v), Y(d.score)]),
      len = Math.hypot(q[0] - p[0], q[1] - p[1]),
      n = Math.ceil(len / 8);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (t * len > 24 && (1 - t) * len > 24)
        taken.push({ x: p[0] + (q[0] - p[0]) * t - 4, y: p[1] + (q[1] - p[1]) * t - 4, w: 8, h: 8 });
    }
  }
  const names = w
    ? mine.map((d) => {
        const tw = d.name.length * 9.2 + 8,
          box = fit(d, tw, 24, 22) ?? {
            x: Math.max(L, Math.min(w - tw - 2, X(d.v) - tw / 2)),
            y: Math.max(2, Y(d.score) - 48),
            w: tw,
            h: 24,
          };
        taken.push(box);
        return { d, box };
      })
    : [];
  taken.push(...dots.filter((d) => !d.side).map((d) => ({ x: X(d.v) - 4, y: Y(d.score) - 4, w: 8, h: 8 })));
  const small = w
    ? [...front].reverse().flatMap((d) => {
        if (d.side) return [];
        const box = fit(d, d.name.length * 6.1 + 4, 15, 6);
        if (!box) return [];
        taken.push(box);
        return [{ d, box }];
      })
    : [];
  const point = (e: PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(),
      px = e.clientX - r.left,
      py = e.clientY - r.top;
    const best = dots.reduce<{ d: Dot; n: number } | null>((m, d) => {
      const n = Math.hypot(X(d.v) - px, Y(d.score) - py);
      return !m || n < m.n ? { d, n } : m;
    }, null);
    setNear(best && best.n < 40 ? best.d.id : null);
  };
  const absent = [pair.a, pair.b].filter((s) => !mine.some((d) => d.id === s.id));
  return (
    <figure className="vs-chart">
      <div className="vs-chart-top">
        <div className="vs-seg" role="group" aria-label="Horizontal axis">
          {(["cost", "time"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={axis === k}
              onClick={() => {
                setAxis(k);
                setNear(null);
              }}
            >
              {k === "cost" ? "Cost" : "Time"}
            </button>
          ))}
        </div>
        <span className="vs-read" aria-live="polite">
          {shown && (
            <>
              {shown.name}{" "}
              <span className="num">
                {shown.score.toFixed(1)}, {fmt(shown)}
              </span>
            </>
          )}
        </span>
      </div>
      <div
        ref={ref}
        className="vs-plot"
        role="img"
        aria-label={`Score against ${axis} per task. ${mine.map((d) => `${d.name}: ${d.score.toFixed(1)}, ${fmt(d)}`).join(". ")}`}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setNear(null);
        }}
      >
        {w > 0 && (
          <>
            <svg width={w} height={H} aria-hidden="true">
              {mine.map((d) => (
                <rect
                  key={d.id}
                  x={X(d.v)}
                  y={Y(d.score)}
                  width={w - R - X(d.v)}
                  height={H - B - Y(d.score)}
                  fill={colorOf(d)}
                  className="vs-ground"
                />
              ))}
              {Array.from({ length: Math.round((y1 - y0) / 10) + 1 }, (_, i) => y0 + i * 10)
                .filter((v) => y1 - y0 <= 50 || v % 20 === 0)
                .map((v) => (
                  <g key={v}>
                    <line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className="vs-grid" />
                    <text x={L - 8} y={Y(v) + 4} textAnchor="end" className="vs-t vs-tn">
                      {v}
                    </text>
                  </g>
                ))}
              <text x={0} y={11} className="vs-t">
                {view.mixName} score
              </text>
              <text x={w - R - 6} y={H - B - 8} textAnchor="end" className="vs-t">
                {axis === "cost"
                  ? view.costBasis === "subscription"
                    ? "Cost per task on plan"
                    : "Cost per task"
                  : "Time per task"}
              </text>
              {(axis === "cost" ? COST_TICKS : TIME_TICKS)
                .filter((v) => X(v) > (free ? X(floor) + 44 : L + 14) && X(v) < w - 22)
                .map((v) => (
                  <text key={v} x={X(v)} y={H - 8} textAnchor="middle" className="vs-t vs-tn">
                    {axis === "cost" ? `$${v}` : v >= 60 ? `${v / 60} min` : `${v}s`}
                  </text>
                ))}
              {free && (
                <text x={X(floor)} y={H - 8} textAnchor="middle" className="vs-t">
                  free
                </text>
              )}
              <path d={path} className="vs-pareto" />
              {dots
                .filter((d) => !d.side)
                .map((d) => (
                  <circle
                    key={d.id}
                    cx={X(d.v)}
                    cy={Y(d.score)}
                    r={d.id === near ? 6 : 4}
                    className="vs-ghost"
                    data-on={d.id === near || undefined}
                    data-front={front.includes(d) || undefined}
                  />
                ))}
              {mine.length === 2 && (
                <line
                  x1={X(mine[0].v)}
                  y1={Y(mine[0].score)}
                  x2={X(mine[1].v)}
                  y2={Y(mine[1].score)}
                  className="vs-join"
                />
              )}
              {small.map(({ d, box }) => (
                <text key={d.id} x={box.x + box.w / 2} y={box.y + 11.5} textAnchor="middle" className="vs-t vs-halo">
                  {d.name}
                </text>
              ))}
              {names.map(({ d, box }) => (
                <text
                  key={d.id}
                  x={box.x + box.w / 2}
                  y={box.y + 17}
                  textAnchor="middle"
                  className="vs-t vs-tname vs-halo"
                >
                  {d.name}
                </text>
              ))}
            </svg>
            {mine.map((d) => (
              <span
                key={d.id}
                className="vs-pin"
                style={{
                  left: X(d.v),
                  top: Y(d.score),
                  borderColor: colorOf(d),
                  borderStyle: d.side === "b" && pair.sameLab ? "dashed" : "solid",
                }}
              >
                <SideLogo s={pair[d.side!]} size={22} />
              </span>
            ))}
          </>
        )}
      </div>
      {absent.length > 0 && (
        <p className="cap">
          {absent
            .map((s) => `${s.name}: ${s.score == null ? "not ranked" : `${axis} per task not measured`}`)
            .join(". ")}
          .
        </p>
      )}
    </figure>
  );
}
