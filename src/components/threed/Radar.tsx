"use client";
/**
 * `/3d`'s radar: each model as a triangle on the page's three measures, after @EthanBuckle10's chart, turned so the outer edge is
 * better on every axis. `centerBest` draws it his way, best at the center, so a smaller triangle is better. The height measure points up, the across measure down right, the back one
 * down left. It opens on the models good on all three; the list beside it adds and removes models, and hovering one spotlights it.
 */
import { useMemo, useState } from "react";
import { Aside } from "./Aside";
import { ModelCard } from "./ModelCard";
import { ICONS } from "./icons";
import { useSize, useText } from "./hooks";
import { ACROSS, DEPTH, UP, brief, byUp, type AxisIndex, type Datum, type Field } from "@/lib/three-d";

/** How many models the radar opens on: more than this and the triangles stop being readable. */
const OPENING = 6;
const ANGLE: Record<AxisIndex, number> = { [UP]: -90, [ACROSS]: 30, [DEPTH]: 150 };
const AXES: AxisIndex[] = [UP, ACROSS, DEPTH];
const RINGS = [0.25, 0.5, 0.75];
/** A second and third model from one lab share its color, so they are told apart by the line. */
const DASHES = [undefined, "7 4", "2 4", "10 3 2 3"];
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The models the radar opens on: good on all three first, then the rest of the frontier, best first. */
export function openingSet(field: Field): string[] {
  const zone = field.points.filter((p) => p.inZone && p.frontier).sort(byUp),
    rest = field.points.filter((p) => p.frontier && !p.inZone).sort(byUp);
  return [...zone, ...rest].slice(0, OPENING).map((p) => p.id);
}

export function Radar({
  field,
  centerBest = false,
  selected,
  setSelected,
}: {
  field: Field;
  centerBest?: boolean;
  selected: string | null;
  setSelected: (id: string | null) => void;
}) {
  const [stageRef, size] = useSize<HTMLDivElement>();
  const text = useText();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [listHover, setListHover] = useState<string | null>(null);
  const opening = useMemo(() => openingSet(field), [field]);
  const drawn = (chosen ?? opening).flatMap((id) => field.byId.get(id) ?? []);
  const hot = hover ?? listHover;
  // The same lab's second and third models take the next dash.
  const dash = useMemo(() => {
    const seen = new Map<string, number>();
    return new Map(
      drawn.map((p) => {
        const n = seen.get(p.labId) ?? 0;
        seen.set(p.labId, n + 1);
        return [p.id, DASHES[n % DASHES.length]];
      }),
    );
  }, [drawn]);
  const toggle = (id: string) => {
    const now = chosen ?? opening;
    setChosen(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  };

  // A phone names the axes short ("Score", "Cost"), which leaves the triangle more of the width.
  // The side names run outward past the corners; below 760px wide the long ones would leave the plot, so they go short.
  const { w, h } = size,
    narrow = w < 560,
    short = w < 760,
    cx = w / 2,
    R = Math.max(40, Math.min(w * (narrow ? 0.39 : 0.34), (h - 80) / 1.5)),
    cy = 34 + R;
  // `at` takes a share of the radius; `of` turns a measure's goodness into one, from the center out or the edge in.
  const at = (i: AxisIndex, f: number): [number, number] => {
    const a = (ANGLE[i] * Math.PI) / 180,
      r = R * clamp(f);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const of = (g: number) => (centerBest ? 1 - g : g);
  const ring = (g: number) => AXES.map((i) => at(i, g).join(",")).join(" ");
  const shape = (p: Datum) => AXES.map((i) => at(i, of(p.good[i])).join(",")).join(" ");
  const hotP = hot ? drawn.find((p) => p.id === hot) : undefined;

  const names = AXES.map((i) => {
    const [x, y] = at(i, 1),
      m = field.measures[i],
      up = i === UP;
    return (
      <text
        key={i}
        className="t3d-axname"
        x={up ? x : x + (i === ACROSS ? 10 : -10) * (narrow ? -1 : 1)}
        y={up ? y - 14 : y + 22}
        textAnchor={up ? "middle" : (i === ACROSS) !== narrow ? "start" : "end"}
      >
        {short ? m.short : m.label}
      </text>
    );
  });
  // Ticks along each spoke, written beside it; one that would land on the center or past the edge is left off.
  const ticks = AXES.flatMap((i) =>
    field.scales[i]
      .ticks(narrow ? 3 : 4)
      .filter((t) => of(t.good) > 0.12 && of(t.good) < 0.97)
      .map((t) => {
        const [x, y] = at(i, of(t.good)),
          up = i === UP;
        return (
          <text
            key={`${i}-${t.label}`}
            className="t3d-tick"
            x={up ? x + 7 : x}
            y={up ? y + 4 : y - 7}
            textAnchor={up ? "start" : "middle"}
          >
            {t.label}
          </text>
        );
      }),
  );
  const values =
    hotP &&
    AXES.map((i) => {
      const [x, y] = at(i, of(hotP.good[i])),
        label = brief(field.measures[i], hotP.raw[i]),
        tw = text(label, 11, 600, true) + 10,
        up = i === UP;
      const bx = Math.max(2, Math.min(w - tw - 2, up ? x - tw / 2 : i === ACROSS ? x + 8 : x - tw - 8)),
        by = up ? y - 26 : y - 9;
      return (
        <g key={i} className="t3d-chip" transform={`translate(${bx + tw / 2} ${by + 9})`}>
          <rect x={-tw / 2} y={-9} width={tw} height={18} rx={4} />
          <text textAnchor="middle" y={4}>
            {label}
          </text>
        </g>
      );
    });

  const card = selected ?? hot;
  return (
    <div className={`t3d-split t3d-body${selected ? " has-card" : ""}`}>
      <div className="t3d-stage t3d-radar">
        <ul className="t3d-legend" aria-label="Models on the radar">
          {drawn.map((p) => (
            <li
              key={p.id}
              className={hot && hot !== p.id ? "is-faded" : undefined}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setHover(p.id);
              }}
              onPointerLeave={() => setHover(null)}
            >
              <button
                type="button"
                className="t3d-legend-name"
                aria-pressed={selected === p.id}
                onClick={() => setSelected(selected === p.id ? null : p.id)}
                onFocus={() => setHover(p.id)}
                onBlur={() => setHover(null)}
              >
                <svg width="22" height="10" aria-hidden="true">
                  <line
                    x1="1"
                    y1="5"
                    x2="21"
                    y2="5"
                    stroke={p.color}
                    strokeWidth="2.5"
                    strokeDasharray={dash.get(p.id)}
                  />
                </svg>
                {p.name}
              </button>
              <button
                type="button"
                className="t3d-legend-x"
                aria-label={`Take ${p.name} off the radar`}
                onClick={() => {
                  toggle(p.id);
                  setHover(null);
                }}
              >
                {ICONS.close}
              </button>
            </li>
          ))}
          {!drawn.length && <li className="t3d-legend-empty">Pick models in the list to compare them.</li>}
        </ul>
        <div className="t3d-radar-plot" ref={stageRef}>
          {w > 0 && (
            <svg
              className="t3d-svg"
              width={w}
              height={h}
              role="img"
              aria-label={`${drawn.length} models on ${AXES.map((i) => field.measures[i].label).join(", ")}; ${centerBest ? "closer to the center" : "farther out"} is better on every axis`}
            >
              <polygon className="t3d-radar-frame" points={ring(1)} />
              {RINGS.map((g) => (
                <polygon key={g} className="t3d-radar-ring" points={ring(g)} />
              ))}
              {AXES.map((i) => {
                const [x, y] = at(i, 1);
                return <line key={i} className="t3d-radar-spoke" x1={cx} y1={cy} x2={x} y2={y} />;
              })}
              {names}
              {centerBest && (
                <>
                  <circle className="t3d-radar-best" cx={cx} cy={cy} r={3} />
                  <text className="t3d-tick" x={cx} y={cy + 16} textAnchor="middle">
                    best
                  </text>
                </>
              )}
              {drawn.map((p) => {
                const faded = !!hot && hot !== p.id,
                  on = hot === p.id || selected === p.id;
                return (
                  <g
                    key={p.id}
                    className={`t3d-radar-model${faded ? " is-faded" : ""}`}
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") setHover(p.id);
                    }}
                    onPointerLeave={() => setHover(null)}
                    onClick={() => setSelected(selected === p.id ? null : p.id)}
                  >
                    <polygon
                      points={shape(p)}
                      fill={p.color}
                      fillOpacity={on ? 0.16 : 0.06}
                      stroke={p.color}
                      strokeWidth={on ? 3 : 2}
                      strokeDasharray={dash.get(p.id)}
                      strokeLinejoin="round"
                    />
                    {AXES.map((i) => {
                      const [x, y] = at(i, of(p.good[i]));
                      return <circle key={i} cx={x} cy={y} r={on ? 4.5 : 3.5} fill={p.color} />;
                    })}
                  </g>
                );
              })}
              {ticks}
              {values}
            </svg>
          )}
        </div>
      </div>
      <Aside
        field={field}
        selected={null}
        chosen={chosen ?? opening}
        onPick={(id) => toggle(id)}
        onHover={setListHover}
        card={
          card && field.byId.get(card) ? (
            <ModelCard
              field={field}
              p={field.byId.get(card)!}
              className={`t3d-dock${selected ? " is-picked" : ""}`}
              onClose={selected ? () => setSelected(null) : undefined}
              onPick={(id) => {
                if (!(chosen ?? opening).includes(id)) toggle(id);
                setSelected(id);
              }}
            />
          ) : null
        }
      />
    </div>
  );
}
