"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/metrics";
import { effortIdx } from "@/lib/model-efforts";
import type { CostRow, ModelView } from "@/lib/model-view";
import { FieldTicks } from "./FieldTicks";
import "./cost-speed.css";

type Metric = {
  id: string;
  title: string;
  better: "lower" | "higher";
  word: string;
  log: boolean;
  fmt: (v: number) => string;
  of: (r: CostRow) => number | undefined;
};

const secs = (v: number) => (v >= 60 ? `${(v / 60).toFixed(v >= 600 ? 0 : 1)} min` : `${v.toFixed(v >= 10 ? 0 : 1)}s`);
const tokens = (v: number) =>
  v >= 1e6
    ? `${+(v / 1e6).toFixed(1)}M`
    : v >= 1000
      ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`
      : `${Math.round(v)}`;
/** Three digits below ten cents, so neighbouring efforts do not print the same cost. */
const cents = (v: number) => (v >= 0.1 ? money(v) : `$${v >= 0.01 ? v.toFixed(3) : v.toPrecision(2)}`);
const positive = (v: number | undefined) => (v && v > 0 ? v : undefined);
const effortName = (r: CostRow) => (r.effort === "default" ? "" : r.effort);
const median = (list: number[]) => {
  if (!list.length) return undefined;
  const s = [...list].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Position of a value between two ends, 0 to 1, on a linear or log scale. */
const scale = (lo: number, hi: number, log: boolean) => {
  const f = log ? Math.log10 : (v: number) => v,
    a = f(lo),
    b = f(hi);
  return (v: number) => (b === a ? 0.5 : (f(v) - a) / (b - a));
};

const SCORE: Metric = {
  id: "score",
  title: "Index score",
  better: "higher",
  word: "highest",
  log: false,
  fmt: (v) => v.toFixed(1),
  of: (r) => r.score,
};
const metricsOf = (floor: number): Metric[] => [
  // A free tier has no place on a log axis; it sits on the floor left of the cheapest paid cost.
  {
    id: "cost",
    title: "Cost per task",
    better: "lower",
    word: "cheapest",
    log: true,
    fmt: (v) => (v === floor ? "free" : cents(v)),
    of: (r) => (r.costUsd === 0 ? floor : positive(r.costUsd)),
  },
  { id: "tpt", title: "Time per task", better: "lower", word: "quickest", log: false, fmt: secs, of: (r) => r.tpt },
  {
    id: "speed",
    title: "Output speed",
    better: "higher",
    word: "fastest",
    log: false,
    fmt: (v) => `${Math.round(v)} tok/s`,
    of: (r) => positive(r.speed),
  },
  {
    id: "latency",
    title: "Time to first token",
    better: "lower",
    word: "quickest",
    log: true,
    fmt: secs,
    of: (r) => positive(r.latency),
  },
  {
    id: "tokens",
    title: "Output tokens per task",
    better: "lower",
    word: "fewest",
    log: true,
    fmt: tokens,
    of: (r) => positive(r.tokens),
  },
];

/** One value per other model: its best-scoring effort that has the metric. */
function fieldOf(rows: CostRow[], modelId: string, of: Metric["of"]) {
  const seen = new Set<string>(),
    out: number[] = [];
  for (const r of rows) {
    if (r.modelId === modelId || seen.has(r.modelId)) continue;
    const v = of(r);
    if (v == null) continue;
    seen.add(r.modelId);
    out.push(v);
  }
  return out;
}

/**
 * What each effort buys: index score, cost and speed as one small chart per metric, all on the same evenly spaced effort columns,
 * with the field's median behind. A model with one effort gets each value on the field instead. Metrics nobody measured are named rather than hidden.
 */
export function ModelCostSpeed({
  data,
  modelId,
  name,
  color,
}: {
  data: ModelView["cost"];
  modelId: string;
  name: string;
  color: string;
}) {
  const { rows, floor, models, timeNote, apiDefaultEffort, fallback } = data;
  const metrics = useMemo(() => metricsOf(floor), [floor]),
    own = useMemo(
      () => rows.filter((r) => r.modelId === modelId).sort((a, b) => effortIdx(a.effort) - effortIdx(b.effort)),
      [rows, modelId],
    );
  const has = metrics.filter((m) => own.some((r) => m.of(r) != null)),
    missing = metrics.filter((m) => !has.includes(m)),
    shown = [SCORE, ...has];
  const notes: [string, ReactNode][] = [];
  if (fallback && has.some((m) => m.id === "cost"))
    notes.push(["cost", `Cost per task from Artificial Analysis: T3 Code has no cost for ${name} yet.`]);
  if (timeNote && has.some((m) => m.id === "tpt"))
    notes.push(["time", `Time per task: ${timeNote.replace(/\.? Hover a model.*$/, "")}.`]);
  if (apiDefaultEffort)
    notes.push([
      "effort",
      <span key="effort" data-api-default-effort>
        API default effort: {apiDefaultEffort}, per Artificial Analysis.
      </span>,
    ]);
  if (missing.length)
    notes.push([
      "missing",
      `Not measured for ${name}: ${missing.map((m) => m.title.toLowerCase()).join(", ")}${missing.some((m) => m.id === "cost") ? " (no published API price yet)" : ""}.`,
    ]);
  return (
    <section className="ec" aria-label="Cost and speed">
      <div className="mp-head">
        <h2>Cost and speed</h2>
        <span className="cap">{models ? `against ${models} ranked models` : ""}</span>
      </div>
      {has.length > 0 &&
        (own.length > 1 ? (
          <div className="ec-steps">
            {shown.map((m) => (
              <StepChart key={m.id} m={m} rows={rows} modelId={modelId} own={own} color={color} />
            ))}
          </div>
        ) : (
          <ul className="ec-one">
            {shown.map((m) => (
              <OneRow key={m.id} m={m} rows={rows} modelId={modelId} own={own[0]} color={color} />
            ))}
          </ul>
        ))}
      {notes.length > 0 && (
        <div className="grid gap-1">
          {notes.map(([id, n]) => (
            <p key={id} className="cap">
              {n}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

const H = 168,
  TOP = 30,
  BOTTOM = 30,
  MEDIAN_W = 58;

function StepChart({
  m,
  rows,
  modelId,
  own,
  color,
}: {
  m: Metric;
  rows: CostRow[];
  modelId: string;
  own: CostRow[];
  color: string;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const mid = useMemo(() => median(fieldOf(rows, modelId, m.of)), [rows, modelId, m]);
  const pts = own.map((r, i) => ({ r, i, v: m.of(r) })),
    known = pts.filter((p): p is { r: CostRow; i: number; v: number } => p.v != null);
  const all = [...known.map((p) => p.v), ...(mid == null ? [] : [mid])],
    lo = Math.min(...all),
    hi = Math.max(...all);
  // Log scale only when the values span it; a flat metric keeps a flat line instead of being stretched into a slope.
  const log = m.log && lo > 0,
    pad = log ? 1 : Math.max((hi - lo) * 0.02, hi * 0.12),
    at = scale(log ? Math.min(lo, hi / 1.6) : Math.max(0, lo - pad), log ? hi : hi + pad * 0.2, log);
  const usable = Math.max(0, w - MEDIAN_W),
    col = usable / own.length,
    x = (i: number) => col * (i + 0.5),
    y = (v: number) => TOP + (1 - at(v)) * (H - TOP - BOTTOM - 8);
  const small = col < 54,
    text = (v: number) =>
      small && m.id === "cost" && v < 1 && m.fmt(v) !== "free"
        ? `${+(v * 100).toPrecision(2)}¢`
        : small
          ? m.fmt(v).replace(" tok/s", "").replace(" min", "m")
          : m.fmt(v).replace(" tok/s", "");
  // Where the line climbs steeply through a value, the value moves left of its dot, out of the line's way.
  const nudge = (i: number, v: number) => {
    const next = known[known.findIndex((q) => q.i === i) + 1],
      half = text(v).length * 3.5;
    if (!next) return x(i);
    return ((y(v) - y(next.v)) * half) / (x(next.i) - x(i)) > 7 ? Math.max(half, x(i) - half + 4) : x(i);
  };
  return (
    <figure className="ec-step">
      <figcaption>
        <h3>
          {m.title}
          {m.id === "speed" && <span className="cap">tok/s</span>}
        </h3>
      </figcaption>
      <div ref={ref} className="ec-plot">
        {w > 0 && (
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={`${m.title}: ${known.map((p) => `${effortName(p.r) || "default"} ${m.fmt(p.v)}`).join(", ")}${mid == null ? "" : `, against a field median of ${m.fmt(mid)}`}`}
          >
            {mid != null && (
              <>
                <line x1={0} x2={usable} y1={y(mid)} y2={y(mid)} className="ec-median" />
                <text x={w} y={y(mid) - 3} textAnchor="end" className="ec-t ec-grey">
                  median
                </text>
                <text x={w} y={y(mid) + 11} textAnchor="end" className="ec-t ec-num ec-grey">
                  {text(mid)}
                </text>
              </>
            )}
            <polyline
              points={known.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            {pts.map((p) => (
              <g key={p.r.id}>
                {p.v != null && (
                  <>
                    <circle
                      cx={x(p.i)}
                      cy={y(p.v)}
                      r={4.5}
                      fill={p.r.estimated && m.id === "score" ? "var(--bone)" : color}
                      stroke={color}
                      strokeWidth={2}
                    />
                    <text x={nudge(p.i, p.v)} y={y(p.v) - 11} textAnchor="middle" className="ec-t ec-num ec-value">
                      {text(p.v)}
                    </text>
                  </>
                )}
                <text
                  x={x(p.i)}
                  y={H - 6}
                  textAnchor="middle"
                  className="ec-t"
                  style={small ? { fontSize: 10 } : undefined}
                >
                  {effortName(p.r)}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>
    </figure>
  );
}

/** A model with one effort has no line to draw: the metric's value and where it sits on the field, better to the right. */
function OneRow({
  m,
  rows,
  modelId,
  own,
  color,
}: {
  m: Metric;
  rows: CostRow[];
  modelId: string;
  own: CostRow;
  color: string;
}) {
  const v = m.of(own)!,
    field = useMemo(() => fieldOf(rows, modelId, m.of), [rows, modelId, m]),
    mid = median(field),
    at = scale(Math.min(...field, v), Math.max(...field, v), m.log),
    pos = (n: number) => (m.better === "lower" ? 1 - at(n) : at(n)) * 100;
  const rank = 1 + field.filter((x) => (m.better === "lower" ? x < v : x > v)).length,
    of = field.length + 1;
  return (
    <li>
      <h3>{m.title}</h3>
      <b className="num">{m.fmt(v)}</b>
      <span className="ec-strip" aria-hidden="true">
        <FieldTicks at={field.map(pos)} />
        <i style={{ left: `${pos(v)}%`, background: color }} />
      </span>
      <span className="cap">
        {rank === 1 ? `${m.word} of ${of}` : `#${rank} of ${of}`}
        {mid != null && `, median ${m.fmt(mid)}`}
      </span>
    </li>
  );
}
