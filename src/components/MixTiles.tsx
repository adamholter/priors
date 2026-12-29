"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { columnsOf, observationsOf } from "@/data/columns";
import type { Snapshot } from "@/data/types";
import type { IndexResult } from "@/engine";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { squarify } from "@/lib/treemap";
import { LabLogo } from "./LabLogo";
import { useMarkColor } from "./model/directory-ui";
import "./mix-tiles.css";

/** `href` is the benchmark's page. Left out for an import, which has none. `lead` is the model that scores best on it, at any reasoning effort. */
export interface MixTile {
  id: string;
  name: string;
  share: number;
  href?: string;
  lead?: { name: string; labId: string; lab: string; color: string };
}

/** An index's benchmarks, heaviest first, each with the model that leads it. */
export function mixTiles(result: IndexResult, snapshot: Snapshot): MixTile[] {
  const models = new Map(snapshot.models.map((m) => [m.id, m])),
    labs = new Map(snapshot.labs.map((l) => [l.id, l])),
    modelOf = columnsOf(snapshot).modelOf;
  return [...result.benchmarks]
    .sort((a, b) => b.share - a.share)
    .map(({ benchmark: b, share }) => {
      let top: { id: string; value: number } | undefined;
      for (const o of observationsOf(snapshot, b.id)) {
        const id = modelOf.get(o.variantId);
        if (
          id &&
          models.has(id) &&
          Number.isFinite(o.value) &&
          (!top || (b.higherIsBetter === false ? o.value < top.value : o.value > top.value))
        )
          top = { id, value: o.value };
      }
      const m = top && models.get(top.id),
        lab = m && labs.get(m.labId);
      return {
        id: b.id,
        name: b.shortName ?? b.name,
        share,
        ...(b.sourceId === "import" ? {} : { href: benchmarkPath(b.id) }),
        ...(m ? { lead: { name: m.name, labId: m.labId, lab: lab?.name ?? m.labId, color: lab?.color ?? "" } } : {}),
      };
    });
}
const pct = (v: number) => (v < 1 ? "<1%" : `${Math.round(v)}%`);

/** What a ranking is made of: a tile per benchmark, sized by its weight and tinted by the lab that leads it, named in place. */
export function MixTiles({ tiles }: { tiles: MixTile[] }) {
  const ref = useRef<HTMLDivElement>(null),
    [w, setW] = useState(1000),
    mark = useMarkColor();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e.contentRect.width) setW(Math.round(e.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A mix of one to three benchmarks needs no wall of color.
  const h = Math.min(w < 520 ? 480 : w < 1100 ? 430 : 380, 60 + tiles.length * 80),
    total = tiles.reduce((s, p) => s + p.share, 0) || 1;
  // The lightest benchmarks keep a tile big enough to hold their weight.
  const boxes = useMemo(
    () =>
      squarify(
        tiles.map((p) => ({ value: Math.max(p.share, total * 0.012), p })),
        w,
        h,
      ),
    [tiles, total, w, h],
  );
  return (
    <div ref={ref} className="mix-tiles" style={{ height: h }}>
      {boxes.map(({ item: { p }, x, y, w: bw, h: bh }) => {
        const size = bw > 170 && bh > 110 ? "lg" : bw > 84 && bh > 58 ? "md" : "sm";
        // A name shrinks until its longest word fits. A word too long at the smallest size ends in an ellipsis, so none is split.
        const word = Math.max(...p.name.split(/\s|(?<=-)/).map((t) => t.length)),
          pad = size === "lg" ? 38 : size === "md" ? 25 : 16;
        const free = (bw - pad) / (word * 0.66),
          type = Math.max(9.5, Math.min(size === "lg" ? 16 : size === "md" ? 13 : 11, free));
        // As many lines as fit above the weight. Too short for both, the name and the weight share one line.
        const room = Math.floor((bh - (size === "lg" ? 64 : size === "md" ? 42 : 29)) / (type * 1.25)),
          lines = Math.max(1, Math.min(room, 4)),
          long = free < 9.5;
        const label = `${p.name}, ${pct(p.share)}${p.lead ? `, led by ${p.lead.name}` : ""}`;
        const box = {
          left: `${(x / w) * 100}%`,
          top: y,
          width: `${(bw / w) * 100}%`,
          height: bh,
          ["--c" as string]: p.lead ? mark({ labId: p.lead.labId, labColor: p.lead.color }) : "var(--grey)",
        };
        const inner = (
          <span className="mix-tile-in">
            <span
              className="mix-tile-name"
              style={{
                fontSize: type,
                ...(long ? { display: "block", maxHeight: `${lines * 1.25}em` } : { WebkitLineClamp: lines }),
              }}
            >
              {p.name}
            </span>
            <span className="mix-tile-foot">
              <b className="num">{pct(p.share)}</b>
              {p.lead && size !== "sm" && (
                <span className="mix-tile-lead">
                  <LabLogo lab={p.lead.labId} name={p.lead.lab} color={p.lead.color} size={size === "lg" ? 18 : 14} />
                  {size === "lg" && bw > 205 && <span className="truncate">{p.lead.name}</span>}
                </span>
              )}
            </span>
          </span>
        );
        return p.href ? (
          <Link
            key={p.id}
            href={p.href as "/"}
            prefetch={false}
            transitionTypes={["nav-forward"]}
            className="mix-tile"
            data-size={size}
            data-short={room < 1 || undefined}
            data-sliver={bw < 36 || undefined}
            style={box}
            title={label}
            aria-label={label}
          >
            {inner}
          </Link>
        ) : (
          <span
            key={p.id}
            className="mix-tile"
            data-size={size}
            data-short={room < 1 || undefined}
            data-sliver={bw < 36 || undefined}
            style={box}
            title={label}
          >
            {inner}
          </span>
        );
      })}
    </div>
  );
}
