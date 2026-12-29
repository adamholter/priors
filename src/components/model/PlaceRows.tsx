"use client";
import Link from "next/link";
import { benchmarkPath } from "@/lib/benchmark-slug";
import type { EndBench } from "@/lib/model-view";
import { fmtValue } from "@/lib/bench-value";

/** One line per benchmark: its name, this model's result and place, and a bar for the share of models it beats with the middle ticked. */
export function PlaceRows({ rows, color, label }: { rows: EndBench[]; color: string; label: string }) {
  return (
    <ul className="mp-rows" aria-label={label}>
      {rows.map((b) => (
        <li key={b.id}>
          <span className="mp-row-name">
            <Link href={benchmarkPath(b.id) as "/"} prefetch={false} className="mp-link truncate" title={b.name}>
              {b.name}
            </Link>
            {b.effort && (
              <span className="cap shrink-0" title={`Its best result here is at ${b.effort} effort`}>
                {b.effort}
              </span>
            )}
          </span>
          <span className="num mp-row-value">{fmtValue(b.unit, b.value)}</span>
          <span className="num mp-row-rank" title={`#${b.rank} of ${b.of} models`}>
            #{b.rank}
          </span>
          <span className="mp-place" aria-hidden="true">
            <i style={{ width: `${Math.max(1.5, b.place * 100)}%`, background: color }} />
            <b />
          </span>
        </li>
      ))}
    </ul>
  );
}
