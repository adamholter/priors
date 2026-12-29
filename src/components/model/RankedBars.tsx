"use client";
import { useState, type ReactNode } from "react";

/** Shown of each end while the list is closed. */
const ENDS = 3;
export interface BarRow {
  key: string;
  /** Place in the field, best first; undefined when the model has none. */ rank?: number;
  of?: number;
  node: ReactNode;
}

/** Best place first by share of the field beaten; rows with no place last. */
export function byPlace<T extends Pick<BarRow, "rank" | "of">>(rows: T[]): T[] {
  const at = (r: T) => (r.rank == null || !r.of ? Infinity : r.of > 1 ? (r.rank - 1) / (r.of - 1) : 0);
  return [...rows].sort((a, b) => at(a) - at(b) || (b.of ?? 0) - (a.of ?? 0));
}

/** A model's bars, best place first: its three best and three worst, the rest a press away. A short list shows whole. */
export function RankedBars({ rows, what, onLeave }: { rows: BarRow[]; what: string; onLeave: () => void }) {
  const [all, setAll] = useState(false);
  const sorted = byPlace(rows),
    placed = sorted.filter((r) => r.rank != null),
    short = rows.length <= ENDS * 2 || placed.length <= ENDS * 2;
  const list = (items: BarRow[], label?: string) => (
    <div className="grid gap-2" role="group" aria-label={label}>
      {label && <h3 className="text-[15px]">{label}</h3>}
      <ol className="grid gap-3 min-w-0">{items.map((r) => r.node)}</ol>
    </div>
  );
  return (
    <div className="grid gap-5 min-w-0" onMouseLeave={onLeave}>
      {all || short ? (
        list(sorted)
      ) : (
        <>
          {list(placed.slice(0, ENDS), "Wins")}
          {list(placed.slice(-ENDS), "Misses")}
        </>
      )}
      {!short && (
        <button
          type="button"
          className="btn-quiet justify-self-start max-sm:min-h-[44px]"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show wins and misses" : `Show all ${rows.length} ${what}`}
        </button>
      )}
    </div>
  );
}
