"use client";
import Link from "next/link";
import { memo, useMemo, useState, type PointerEvent } from "react";
import { fmtResult, gapOf, rivals, type Rival } from "@/lib/bench-gap";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { FieldTicks } from "./FieldTicks";
import type { Color, Item } from "./ModelBenchmarks";

/** One line per benchmark: the whole field as ticks with this model in its lab color, and in words how far ahead or behind it is, and of whom. */
export function BenchMargins({ rows, modelId, color }: { rows: Item[]; modelId: string; color: Color }) {
  return (
    <ul className="eb-margins" aria-label="Benchmarks">
      {rows.map((x) => (
        <Row key={x.id} x={x} modelId={modelId} color={color} />
      ))}
    </ul>
  );
}

const Row = memo(function Row({ x, modelId, color }: { x: Item; modelId: string; color: Color }) {
  const others = useMemo(() => rivals(x.field, x.b, modelId, color.name), [x, modelId, color]),
    gap = gapOf(x.b, x.value, others);
  const [near, setNear] = useState<Rival | null>(null);
  const values = [x.value, ...others.map((o) => o.value)],
    lo = Math.min(...values),
    hi = Math.max(...values),
    lower = x.b.higherIsBetter === false;
  const pos = (v: number) => {
    const t = hi === lo ? 1 : (v - lo) / (hi - lo);
    return (lower && hi !== lo ? 1 - t : t) * 100;
  };
  // Pointing at (or tapping) the strip names the nearest model in the same place the gap is written.
  const point = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect(),
      at = ((e.clientX - r.left) / r.width) * 100;
    setNear(
      others.reduce<Rival | null>(
        (a, o) => (!a || Math.abs(pos(o.value) - at) < Math.abs(pos(a.value) - at) ? o : a),
        null,
      ),
    );
  };
  return (
    <li>
      <span className="eb-name">
        <Link href={benchmarkPath(x.id) as "/"} prefetch={false} title={x.name}>
          {x.name}
        </Link>
        {x.effort && <span className="cap">{x.effort}</span>}
      </span>
      <span className="num eb-value">{fmtResult(x.unit, x.value)}</span>
      <span className="num eb-rank" data-first={x.rank === 1 || undefined} title={`#${x.rank} of ${x.of}`}>
        #{x.rank}
      </span>
      <span
        className="eb-strip"
        aria-hidden="true"
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setNear(null);
        }}
      >
        <span>
          <FieldTicks at={others.map((o) => pos(o.value))} />
          {near && <i style={{ left: `${pos(near.value)}%` }} />}
          <b style={{ left: `${pos(x.value)}%`, background: color.lab }} />
        </span>
      </span>
      <span className="eb-gap">
        {near ? (
          <>
            <b className="num">{fmtResult(x.unit, near.value)}</b> {near.name}
          </>
        ) : (
          <>
            {gap.sign && (
              <b className="num" data-good={x.rank === 1 || undefined}>
                {gap.sign}
              </b>
            )}{" "}
            {gap.text}
          </>
        )}
      </span>
    </li>
  );
});
