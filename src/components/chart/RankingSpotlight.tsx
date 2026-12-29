"use client";
import { useEffect, useState, type RefObject } from "react";
import type { ECharts } from "echarts";
import { chartLabel, isEstimated, modelLabel } from "@/lib/metrics";
import type { Lab } from "@/data/types";
import { marginLabel, spotlightLines, spotlights } from "./spotlight-marks";
import { gridRect, pxOf, textWidth } from "./chart-key-geometry";
import { markColor, markSize, type ChartPalette } from "./theme-tokens";
import type { ScatterPoint } from "./scatter-option";
import { useSpotlightModel } from "./ranking-spotlight";
import "./ranking-spotlight.css";

export function RankingSpotlight({
  chart,
  points,
  labs,
  pal,
  links,
  bars,
  dotScale = 1,
}: {
  chart: RefObject<ECharts | null>;
  points: ScatterPoint[];
  labs: Lab[];
  pal: ChartPalette;
  links?: boolean;
  dotScale?: number;
  bars?: (ScatterPoint | undefined)[];
}) {
  const id = useSpotlightModel(),
    c = chart.current;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!id || !c) return;
    const draw = () => tick((n) => n + 1);
    c.on("finished", draw);
    return () => {
      if (!c.isDisposed()) c.off("finished", draw);
    };
  }, [c, id]);
  if (!id || !c || c.isDisposed()) return null;
  const matches = (p: ScatterPoint) => spotlights(id, p.r.model.id);
  const selected = points.filter(matches),
    g = gridRect(c);
  if (!selected.length || !g) return null;
  const W = c.getWidth(),
    H = c.getHeight(),
    best = selected.reduce((a, b) => (a.r.score >= b.r.score ? a : b));
  const color = markColor(labs.find((l) => l.id === best.r.model.labId)?.color, pal, best.r.model.labId);
  const dots = bars
    ? []
    : selected.flatMap((p) => {
        const at = pxOf(c, p);
        return at ? [{ ...at, p }] : [];
      });
  const at = dots.find((d) => d.p === best);
  const name = best.r.model.name,
    size = 12 * (pal.size?.text ?? 1),
    w = textWidth(name, size);
  let x = 0,
    y = 0,
    leader: { x1: number; y1: number; x2: number; y2: number } | undefined;
  const left = Math.max(0, g.x - 6),
    top = Math.max(0, g.y - 10),
    bottom = Math.min(H, g.y + g.height + 8);
  const outside: { x: number; y: number; width: number; height: number }[] = [];
  let wash = `M${left},${top}H${W}V${bottom}H${left}Z`;
  if (bars) {
    const slot = g.width / bars.length;
    bars.forEach((p, i) => {
      if (!p || !matches(p)) return;
      const center = c.convertToPixel({ xAxisIndex: 0 }, i) as number,
        l = center - slot / 2;
      wash += `M${l},${top}h${slot}V${bottom}H${l}Z`;
      if (p === best) x = center;
    });
    y = Math.max(size, top - 5);
  } else {
    if (!at) return null;
    // Keep the visible name where ECharts put it, even when it belongs to another effort.
    const host = c.getDom().getBoundingClientRect();
    const names = new Set(points.flatMap(({ r }) => [modelLabel(r), chartLabel(r), r.variant.effort.toUpperCase()]));
    let existing: DOMRect | undefined;
    for (const text of c.getDom().querySelectorAll("svg text")) {
      if (!names.has(text.textContent ?? "")) continue;
      const b = text.getBoundingClientRect();
      if (text.textContent === name) existing = b;
      // ECharts allows names into the margins. Fade the whole name, including its halo.
      const box = marginLabel(b.left - host.left, b.top - host.top, b.width, b.height, left, top, bottom);
      if (box) outside.push(box);
    }
    if (existing && existing.width && existing.left >= host.left && existing.right <= host.right) {
      x = existing.left + existing.width / 2 - host.left;
      y = existing.top + existing.height / 2 - host.top + size / 3;
      const endX = Math.max(x - existing.width / 2, Math.min(x + existing.width / 2, at.x)),
        endY = y - size / 3;
      const distance = (d: { x: number; y: number }) => Math.hypot(d.x - endX, d.y - endY);
      const near = dots.reduce((a, b) => (distance(a) < distance(b) ? a : b));
      if (distance(near) > 15) leader = { x1: near.x, y1: near.y, x2: endX, y2: endY };
    } else {
      x = at.x + (at.x + 10 + w <= W ? 1 : -1) * (10 + w / 2);
      y = at.y + size / 3;
    }
  }
  return (
    <svg
      ref={(svg) => {
        if (!svg) return;
        const host = c.getDom();
        host.dataset.spotlight = id;
        host.dataset.faded = String(points.length - selected.length);
        return () => {
          delete host.dataset.spotlight;
          delete host.dataset.faded;
        };
      }}
      aria-hidden="true"
      className="ranking-spotlight absolute inset-0 pointer-events-none z-[3]"
      width="100%"
      height="100%"
    >
      <g fill={pal.bg} opacity={0.84}>
        <path d={wash} fillRule="evenodd" />
        {outside.map((box, i) => (
          <rect key={i} {...box} />
        ))}
      </g>
      {links &&
        spotlightLines(dots).map((group) => (
          <polyline
            key={group[0].p.r.model.id}
            points={group.map((d) => `${d.x},${d.y}`).join(" ")}
            stroke={color}
            strokeWidth={1.8}
            fill="none"
          />
        ))}
      {leader && <line {...leader} stroke={color} strokeWidth={1} />}
      {dots.map(({ x, y, p }) => (
        <circle
          key={p.r.variant.id}
          cx={x}
          cy={y}
          r={5 * markSize(pal) * dotScale}
          fill={isEstimated(p.r) ? pal.bg : color}
          stroke={isEstimated(p.r) ? color : pal.ink}
          strokeWidth={1.5}
        />
      ))}
      <text
        x={Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x))}
        y={Math.max(size + 2, Math.min(H - 4, y))}
        textAnchor="middle"
        fontFamily={pal.fonts?.sans}
        fontSize={size}
        fontWeight={600}
        fill={pal.ink}
        stroke={pal.bg}
        strokeWidth={4}
        paintOrder="stroke"
      >
        {name}
      </text>
    </svg>
  );
}
