"use client";
/** A model's mark inside an SVG: its lab's logo on a paper disc ringed in the lab color. */
import { useChartPalette } from "@/components/chart/echarts";
import { labLogo } from "@/data/lab-logos";
import type { Datum } from "@/lib/three-d";

export function SvgMark({
  p,
  x,
  y,
  r,
  muted,
  hot,
  zone,
}: {
  p: Datum;
  x: number;
  y: number;
  r: number;
  muted?: boolean;
  hot?: boolean;
  /** Ringed in the best-corner color. */ zone?: boolean;
}) {
  const dark = useChartPalette().dark,
    logo = labLogo(p.labId),
    s = r * 1.3;
  return (
    <g
      className={`t3d-mark${muted ? " is-muted" : ""}${hot ? " is-hot" : ""}`}
      transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}
    >
      {zone && <circle r={r + 3.5} className="t3d-mark-zone" />}
      <circle r={r} className="t3d-mark-disc" style={{ stroke: p.color }} />
      {logo?.file ? (
        <image
          href={`/logos/${logo.file}`}
          x={-s / 2}
          y={-s / 2}
          width={s}
          height={s}
          preserveAspectRatio="xMidYMid meet"
          className={`lab-logo${logo.dark ? ` lab-logo-${logo.dark}` : ""}${dark ? " is-dark" : ""}`}
        />
      ) : (
        <text y={r * 0.38} textAnchor="middle" fontSize={r * 1.1} className="t3d-mark-letter">
          {p.labName.slice(0, 1).toUpperCase()}
        </text>
      )}
    </g>
  );
}
