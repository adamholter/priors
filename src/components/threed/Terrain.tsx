"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChartPalette } from "../chart/echarts";
import { Aside } from "./Aside";
import { BudgetCard, ModelCard } from "./ModelCard";
import { SvgMark } from "./Mark";
import { useGestures, useGlide, usePinchWheel, useSize, useText } from "./hooks";
import { placeLabels, slotMemory, type Placed, type Rect } from "@/lib/label-place";
import { ACROSS, DEPTH, UP, labelOrder, type Datum, type Field } from "@/lib/three-d";
import {
  HIGH,
  HOME,
  MAP,
  S,
  buildTerrain,
  cellAt,
  depthOf,
  floorOf,
  lens,
  mapness,
  pinOf,
  project,
  rayHit,
  worldX,
  worldZ,
  type Lens,
  type Terrain as Surface,
  type V3,
} from "@/lib/terrain";
import { createScene, type TerrainScene } from "./terrain-scene";

export type Probe = { bx: number; bz: number; y: number };
/** A tall phone stage looks down a little more steeply, so the surface uses the height it has. */
export const homeEl = () => (typeof window !== "undefined" && window.innerWidth < 640 ? 44 : HOME.el);

/** The surface with its names, and the list and card beside it. */
export function Terrain({
  field,
  cam,
  map,
  selected,
  setSelected,
  probe,
  setProbe,
  beaten,
}: {
  /** Open looking straight down: the Map button was the last view asked for. */ map: boolean;
  field: Field;
  cam: ReturnType<typeof useGlide<[number, number, number]>>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  probe: Probe | null;
  setProbe: (p: Probe | null) => void;
  beaten: boolean;
}) {
  const [stageRef, size, stageEl] = useSize<HTMLDivElement>();
  const dark = useChartPalette().dark;
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<TerrainScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [listHover, setListHover] = useState<string | null>(null);
  const [hovering, setHovering] = useState<Probe | null>(null);
  const text = useText();
  // Names keep their spot from frame to frame; new data starts them fresh.
  const slots = useMemo(() => slotMemory(field), [field]);

  const terrain = useMemo(() => buildTerrain(field.points), [field]);
  const ticks = useMemo(
    () => field.scales.map((s, i) => s.ticks(i === UP ? 5 : 4).filter((t) => t.good > 0.015 && t.good < 0.985)),
    [field],
  );
  const hot = selected ?? hover ?? listHover;

  useEffect(() => {
    let live = true,
      made: TerrainScene | undefined;
    if (!host.current) return;
    createScene(host.current).then(
      (s) => {
        if (!live) {
          s.dispose();
          return;
        }
        made = s;
        setScene(s);
      },
      () => setFailed(true),
    );
    return () => {
      live = false;
      made?.dispose();
      setScene(null);
    };
  }, []);
  useEffect(() => {
    if (!scene) return;
    // The theme's CSS variables change in the same tick as the palette: read them a frame later.
    const f = requestAnimationFrame(() =>
      scene.build({
        terrain,
        dark,
        hot: hot && field.byId.get(hot)?.frontier ? hot : null,
        ticksX: ticks[ACROSS].map((t) => 1 - t.good),
        ticksZ: ticks[DEPTH].map((t) => 1 - t.good),
        ticksY: ticks[UP].map((t) => t.good),
        medX: 1 - field.median[ACROSS],
        medZ: 1 - field.median[DEPTH],
      }),
    );
    return () => cancelAnimationFrame(f);
  }, [scene, terrain, dark, hot, field, ticks]);

  // A short turn into place on opening: motion is the depth cue people read best.
  const opened = useRef(false),
    openOnMap = useRef(map),
    glide = cam.to,
    jump = cam.jump;
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    jump([-28, 56, 1]);
    const f = requestAnimationFrame(() => glide(openOnMap.current ? [MAP.az, MAP.el, 1] : [HOME.az, homeEl(), 1]));
    return () => {
      cancelAnimationFrame(f);
      opened.current = false;
    };
  }, [glide, jump]);

  const [az, el, zoom] = cam.value,
    flat = mapness(el),
    narrow = size.w < 600;
  const mix = (a: number, b: number) => a + (b - a) * flat;
  const L = useMemo<Lens>(
    () =>
      lens(
        { az, el, zoom },
        size.w || 800,
        size.h || 600,
        narrow
          ? { l: mix(26, 52), r: mix(26, 12), t: mix(30, 14), b: mix(58, 50) }
          : { l: mix(84, 96), r: mix(70, 28), t: mix(30, 22), b: mix(64, 58) },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [az, el, zoom, size.w, size.h, narrow, flat],
  );
  useEffect(() => {
    scene?.draw({ az, el, zoom }, L, size.w, size.h);
  }, [scene, L, az, el, zoom, size.w, size.h]);

  const crowded = field.points.filter((p) => p.frontier).length > 18;
  const R = (narrow ? 9 : 11) - (crowded ? 2 : 0);
  const pins = field.points
    .filter((p) => p.frontier || beaten || p.id === hot)
    .map((p) => {
      const at = pinOf(p),
        [x, y] = project(L, at);
      return { p, at, x, y, depth: depthOf(L, at), r: p.frontier ? R : narrow ? 5.5 : 7 };
    })
    .sort((a, b) => a.depth - b.depth);
  const pinAt = (x: number, y: number) =>
    [...pins].reverse().find((k) => Math.hypot(k.x - x, k.y - y) <= Math.max(k.r + 4, 16))?.p.id ?? null;
  const probeAt = (x: number, y: number): Probe | null => {
    const h = rayHit(terrain, L, x, y);
    return h ? { bx: h.bx, bz: h.bz, y: h.at[1] } : null;
  };

  const gestures = useGestures({
    onDrag: (dx, dy, touch) => {
      const [a, e, z] = cam.live.current;
      cam.jump([
        a < -74 || a > -16
          ? Math.max(a - 6, Math.min(a + 6, a - dx * 0.35))
          : Math.max(-74, Math.min(-16, a - dx * 0.35)),
        touch ? e : Math.max(16, Math.min(90, e + dy * 0.35)),
        z,
      ]);
    },
    onPinch: (k) => {
      const [a, e, z] = cam.live.current;
      cam.jump([a, e, Math.max(0.7, Math.min(3, z * k))]);
    },
    onTap: (x, y) => {
      const id = pinAt(x, y);
      if (id) {
        setProbe(null);
        setSelected(id === selected ? null : id);
        return;
      }
      setSelected(null);
      setProbe(probeAt(x, y));
    },
    onHover: (at) => {
      if (!at) {
        setHover(null);
        setHovering(null);
        return;
      }
      const id = pinAt(at.x, at.y);
      setHover(id);
      setHovering(id ? null : probeAt(at.x, at.y));
    },
  });
  usePinchWheel(
    stageEl,
    (k) => {
      const [a, e, z] = cam.live.current;
      cam.jump([a, e, Math.max(0.7, Math.min(3, z * k))]);
    },
    size.w > 0,
  );

  // Axis values along the two near edges of the floor, and the up axis ruled at the outer corners.
  const blocked: Rect[] = [];
  const clampX = (x: number, w: number) => Math.max(4 + w / 2, Math.min(size.w - 4 - w / 2, x));
  const edge = (axis: 0 | 2) => {
    const at = (u: number): V3 => (axis === ACROSS ? [worldX(u), 0, S / 2] : [-S / 2, 0, worldZ(u)]);
    const p0 = project(L, at(0.5)),
      p1 = project(L, axis === ACROSS ? [0, 0, S / 2 + 1] : [-S / 2 - 1, 0, 0]);
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1,
      ox = (p1[0] - p0[0]) / len,
      oy = (p1[1] - p0[1]) / len;
    const anchor = ox < -0.35 ? "end" : ox > 0.35 ? "start" : "middle";
    const marks: { x: number; y: number; label: string; anchor: string }[] = [];
    let lastRect: Rect | undefined;
    // Values sit below the floor's thickness, which shows only when the view is tilted.
    const thick = oy > 0.2 ? 0.22 * L.zy * Math.cos((el * Math.PI) / 180) : 0;
    for (const t of ticks[axis]) {
      const q = project(L, at(1 - t.good)),
        x = q[0] + ox * 10,
        y = q[1] + oy * 12 + 4 + thick,
        w = text(t.label, 11, 400, true);
      const rect = { x: anchor === "end" ? x - w : anchor === "start" ? x : x - w / 2, y: y - 10, w, h: 13 };
      if (rect.x < 1 || rect.x + rect.w > size.w - 1 || rect.y + rect.h > size.h) continue;
      if (lastRect && Math.abs(rect.x - lastRect.x) < Math.max(w, lastRect.w) + 4 && Math.abs(rect.y - lastRect.y) < 13)
        continue;
      lastRect = rect;
      blocked.push(rect);
      marks.push({ x, y, label: t.label, anchor });
    }
    const m = field.measures[axis];
    const title = narrow ? m.short : m.label,
      hint = `${m.better === "lower" ? "less" : "more"} is better`;
    const w = Math.max(text(title, 12.5, 600), text(hint, 11.5, 400));
    // The name sits outward of the values, past their widest one.
    const widest = Math.max(0, ...marks.map((k) => text(k.label, 11, 400, true)));
    const reach = 30 + Math.abs(ox) * (widest + w / 2 - 6) + Math.abs(oy) * 6 + thick;
    const q = project(L, at(axis === ACROSS ? mix(0.62, 0.5) : mix(0.6, 0.5)));
    let x = q[0] + ox * reach,
      y = q[1] + oy * reach;
    for (
      let i = 0;
      i < 6 && blocked.some((b) => x - w / 2 < b.x + b.w && x + w / 2 > b.x && y - 12 < b.y + b.h && y + 18 > b.y);
      i++
    ) {
      x += ox * 8;
      y += oy * 8;
    }
    // Straight down the left side of the map there is no room for a sideways name: it runs along the edge.
    const turned = axis === DEPTH && flat > 0.5;
    if (turned) {
      x = Math.max(12, q[0] - widest - 24);
      y = q[1];
    } else {
      x = clampX(x, w);
      y = Math.max(16, Math.min(size.h - 22, y + (oy > 0.3 ? 8 : 0)));
    }
    blocked.push(turned ? { x: x - 16, y: y - w / 2, w: 32, h: w } : { x: x - w / 2, y: y - 12, w, h: 30 });
    return (
      <g key={axis}>
        {marks.map((k) => (
          <text key={k.label} className="t3d-tick" x={k.x} y={k.y} textAnchor={k.anchor as "end"}>
            {k.label}
          </text>
        ))}
        <g transform={`translate(${x} ${y})${turned ? " rotate(-90)" : ""}`} textAnchor="middle">
          <text className="t3d-axname">{title}</text>
          <text className="t3d-hint" y={14}>
            {hint}
          </text>
        </g>
      </g>
    );
  };
  const ruler = (cx: number, cz: number, side: -1 | 1, named: boolean) => {
    const top = project(L, [cx, HIGH, cz]),
      up = field.measures[UP];
    const name = up.label,
      w = text(name, 12.5, 600),
      x = clampX(top[0], w),
      y = Math.max(14, top[1] - 12);
    if (named) blocked.push({ x: x - w / 2, y: y - 12, w, h: 16 });
    return (
      <g opacity={1 - flat}>
        {ticks[UP].map((t) => {
          const q = project(L, [cx, t.good * HIGH, cz]),
            tw = text(t.label, 11, 400, true),
            tx = Math.max(side < 0 ? tw + 2 : 2, Math.min(size.w - (side > 0 ? tw + 2 : 2), q[0] + side * 7));
          if (flat < 0.5) blocked.push({ x: side < 0 ? tx - tw : tx, y: q[1] - 7, w: tw, h: 14 });
          return (
            <text key={t.label} className="t3d-tick" x={tx} y={q[1] + 4} textAnchor={side < 0 ? "end" : "start"}>
              {t.label}
            </text>
          );
        })}
        {named && (
          <text className="t3d-axname" x={x} y={y} textAnchor="middle">
            {name}
          </text>
        )}
      </g>
    );
  };
  const edges =
    size.w > 0 ? (
      <>
        {edge(ACROSS)}
        {edge(DEPTH)}
        {flat < 0.99 && ruler(-S / 2, -S / 2, -1, true)}
        {flat < 0.99 && !narrow && ruler(S / 2, S / 2, 1, false)}
      </>
    ) : null;

  // Names, placed after the axes have taken their space.
  const marksOnStage = pins.map((k) => ({ id: k.p.id, x: k.x, y: k.y, r: k.r + 1 }));
  // Each model is named once, at its highest effort on the surface (all efforts puts several of its pins there).
  const named = new Set<string>();
  const once = (p: Datum) => {
    if (p.id !== hot && named.has(p.modelId)) return false;
    named.add(p.modelId);
    return true;
  };
  const wanted = labelOrder(
    pins.map((k) => k.p),
    [selected, hover, listHover],
  )
    .filter((p) => (p.frontier || p.id === hot) && once(p))
    .map((p) => {
      const k = pins.find((q) => q.p.id === p.id)!,
        score = narrow ? "" : field.measures[UP].format(p.raw[UP]);
      return {
        id: p.id,
        x: k.x,
        y: k.y,
        r: k.r + (p.inZone ? 5 : 1),
        w: text(p.name, 12, p.id === hot ? 700 : 500) + (score ? text(score, 11, 400, true) + 6 : 0) + 4,
        h: 16,
        score,
      };
    });
  const names: Map<string, Placed> =
    size.w > 0
      ? placeLabels(
          wanted,
          marksOnStage,
          blocked,
          { x: 3, y: 3, w: size.w - 6, h: size.h - 6 },
          slots,
          [4, 0, 5, 1, 2, 6, 3, 7],
        )
      : new Map();

  // The crosshair: a model's own place when one is picked or hovered, else the budget under the pointer.
  const model = hot ? field.byId.get(hot) : undefined;
  const budget = model ? null : (hovering ?? probe);
  const cross: Probe | null = model ? { ...floorOf(model), y: model.good[UP] * HIGH } : budget;
  const crosshair = () => {
    if (!cross || !size.w) return null;
    const x = worldX(cross.bx),
      z = worldZ(cross.bz),
      top = project(L, [x, cross.y, z]),
      foot = project(L, [x, 0, z]),
      fx = project(L, [x, 0, S / 2]),
      fz = project(L, [-S / 2, 0, z]);
    const chip = (q: [number, number], label: string, dy: number) => {
      const w = text(label, 11, 500, true) + 12,
        cx = clampX(q[0], w),
        cy = Math.max(10, Math.min(size.h - 11, q[1] + dy));
      return (
        <g className="t3d-chip" transform={`translate(${cx} ${cy})`}>
          <rect x={-w / 2} y={-9} width={w} height={18} rx={4} />
          <text textAnchor="middle" y={4}>
            {label}
          </text>
        </g>
      );
    };
    const wallZ = project(L, [x, cross.y, -S / 2]),
      corner = project(L, [-S / 2, cross.y, -S / 2]);
    const cell = !model ? cellAt(terrain, cross.bx, cross.bz) : undefined;
    return (
      <g className="t3d-cross" pointerEvents="none">
        {cell && <Outline terrain={terrain} id={cell.owner.id} L={L} />}
        <path d={`M${top}L${foot}L${fx}M${foot}L${fz}`} />
        {model && flat < 0.5 && <path d={`M${top}L${wallZ}L${corner}`} />}
        {!model && <circle cx={top[0]} cy={top[1]} r={4} />}
        {chip(fx, field.measures[ACROSS].format(field.scales[ACROSS].value(1 - cross.bx)), 14)}
        {chip(fz, field.measures[DEPTH].format(field.scales[DEPTH].value(1 - cross.bz)), flat > 0.5 ? 0 : 14)}
        {model && flat < 0.5 && chip([corner[0] - 24, corner[1]], field.measures[UP].format(model.raw[UP]), 0)}
      </g>
    );
  };

  const card = selected ?? hover;
  const budgetCard = !card && (hovering ?? probe);
  const pick = (id: string) => {
    setProbe(null);
    setSelected(id === selected ? null : id);
  };

  return (
    <div className={`t3d-split t3d-body${selected || probe ? " has-card" : ""}`}>
      <div className="t3d-stage" ref={stageRef}>
        <div ref={host} className="t3d-gl" aria-hidden="true" />
        {failed && (
          <p role="alert" className="t3d-fail">
            This browser could not start WebGL, which the surface needs. The list still has every model.
          </p>
        )}
        <svg
          className={`t3d-svg t3d-surface${hover ? " is-over" : ""}`}
          width={size.w}
          height={size.h}
          role="img"
          aria-label={`Best ${field.measures[UP].label} reachable at each ${field.measures[ACROSS].label} and ${field.measures[DEPTH].label}`}
          {...gestures}
          onDoubleClick={() => cam.to([HOME.az, homeEl(), 1])}
        >
          {edges}
          {beaten &&
            pins
              .filter((k) => !k.p.frontier)
              .map((k) => {
                const f = floorOf(k.p),
                  over = cellAt(terrain, f.bx + 1e-5, f.bz + 1e-5);
                if (!over) return null;
                const q = project(L, [k.at[0], over.h * HIGH, k.at[2]]);
                return flat < 0.5 ? <path key={k.p.id} className="t3d-gap" d={`M${k.x},${k.y}L${q}`} /> : null;
              })}
          {[...names].map(
            ([id, n]) =>
              n.leader && (
                <path
                  key={id}
                  className="t3d-leader"
                  d={`M${n.leader[0]},${n.leader[1]}L${n.leader[2]},${n.leader[3]}`}
                />
              ),
          )}
          {crosshair()}
          {pins.map((k) => (
            <SvgMark
              key={k.p.id}
              p={k.p}
              x={k.x}
              y={k.y}
              r={k.p.id === hot ? k.r + 2 : k.r}
              muted={!k.p.frontier}
              hot={k.p.id === hot}
              zone={k.p.inZone && k.p.frontier}
            />
          ))}
          {/* A plate of page color under each name: over lit and shaded faces alike it reads the same. */}
          {wanted.map((w) => {
            const n = names.get(w.id);
            return n ? (
              <g key={w.id}>
                <rect className="t3d-plate" x={n.x - 1} y={n.y} width={w.w + 2} height={16} rx={2} />
                <text className={`t3d-name${w.id === hot ? " is-hot" : ""}`} x={n.x + 2} y={n.y + 12}>
                  {field.byId.get(w.id)!.name}
                  {w.score && (
                    <tspan className="t3d-num" dx={6}>
                      {w.score}
                    </tspan>
                  )}
                </text>
              </g>
            ) : null;
          })}
        </svg>
      </div>
      <Aside
        field={field}
        selected={selected}
        onPick={pick}
        onHover={setListHover}
        card={
          card && field.byId.get(card) ? (
            <ModelCard
              field={field}
              p={field.byId.get(card)!}
              className={`t3d-dock${selected ? " is-picked" : ""}`}
              onClose={selected ? () => setSelected(null) : undefined}
              onPick={pick}
            />
          ) : budgetCard ? (
            <BudgetCard
              field={field}
              a={budgetCard.bx}
              c={budgetCard.bz}
              className={`t3d-dock${!hovering && probe ? " is-picked" : ""}`}
              onClose={!hovering && probe ? () => setProbe(null) : undefined}
              onPick={pick}
            />
          ) : null
        }
      />
    </div>
  );
}

/** The outline of one model's terrace: every budget at which it is the one to use. */
function Outline({ terrain, id, L }: { terrain: Surface; id: string; L: Lens }) {
  const segs: string[] = [];
  for (const c of terrain.cells) {
    if (c.owner.id !== id) continue;
    const y = c.h * HIGH + 0.02,
      p = (bx: number, bz: number) => project(L, [worldX(bx), y, worldZ(bz)]).join(",");
    const other = (i: number, j: number) => terrain.grid[i]?.[j]?.owner.id !== id;
    if (other(c.i - 1, c.j)) segs.push(`M${p(c.x0, c.z0)}L${p(c.x0, c.z1)}`);
    if (other(c.i + 1, c.j)) segs.push(`M${p(c.x1, c.z0)}L${p(c.x1, c.z1)}`);
    if (other(c.i, c.j - 1)) segs.push(`M${p(c.x0, c.z0)}L${p(c.x1, c.z0)}`);
    if (other(c.i, c.j + 1)) segs.push(`M${p(c.x0, c.z1)}L${p(c.x1, c.z1)}`);
  }
  return <path className="t3d-outline" d={segs.join("")} />;
}
