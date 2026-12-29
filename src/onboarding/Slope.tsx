"use client";
/** The search view's ranking: your order on the left, the mix's on the right, and a line from each model's one place to its other. Lines flatten as the fit improves. */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Mark, labStyle, type Describe } from "./parts";
import { useMedia, useRowHeight, useSeenOrder } from "./list-hooks";
import { lineState, slopePath } from "./view";

/** Eases a set of numbers toward new targets on the same curve as the rows beside them. */
function useTween(target: Record<string, number>, ms = 520) {
  const [now, setNow] = useState(target);
  const current = useRef(target),
    goal = useRef(target);
  const key = JSON.stringify(target);
  useEffect(() => {
    goal.current = target;
  });
  useEffect(() => {
    const from = current.current,
      to = goal.current,
      t0 = performance.now();
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = requestAnimationFrame(function frame(t) {
      const p = quick ? 1 : Math.max(0, Math.min(1, (t - t0) / ms)),
        eased = 1 - Math.pow(1 - p, 4);
      const next = Object.fromEntries(
        Object.entries(to).map(([k, v]) => [k, (from[k] ?? v) + (v - (from[k] ?? v)) * eased]),
      );
      current.current = next;
      setNow(next);
      if (p < 1) raf = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(raf);
  }, [key, ms]);
  return now;
}

export function Slope({
  order,
  live,
  info,
  scores,
  ranked,
}: {
  order: string[];
  /** The lineup as the mix ranks it now. */ live: string[];
  info: Describe;
  scores: Map<string, number>;
  /** Whether the search has a ranking yet. */ ranked: boolean;
}) {
  const body = useRef<HTMLDivElement>(null);
  const ids = useSeenOrder(order),
    n = order.length;
  // Phones and tablets give every row a finger's height: tapping one follows its line.
  const narrow = useMedia("(max-width: 899.98px)");
  const row = useRowHeight(body, ".ob-l-name, .ob-r-name", narrow ? 44 : 36, 6, [...order].sort().join());
  const at = new Map(live.map((id, i) => [id, i]));
  const eased = useTween(Object.fromEntries(order.map((id) => [id, at.get(id) ?? 0])));
  const [followed, setFollowed] = useState<string | null>(null);
  // A mouse follows while it is over a row; a finger taps once to follow and again to let go, so nothing sticks by accident.
  const mouse = (e: PointerEvent) => e.pointerType === "mouse";
  const follow = (id: string) => ({
    "data-followed": followed === id || undefined,
    onPointerEnter: (e: PointerEvent) => {
      if (mouse(e)) setFollowed(id);
    },
    onPointerLeave: (e: PointerEvent) => {
      if (mouse(e)) setFollowed(null);
    },
    onPointerUp: (e: PointerEvent) => {
      if (!mouse(e)) setFollowed((f) => (f === id ? null : id));
    },
  });
  return (
    <div
      className="ob-slope-body"
      ref={body}
      data-following={followed ? true : undefined}
      style={{ height: n * row, "--row": `${row}px` } as CSSProperties}
    >
      <ol className="ob-left" aria-label="Your order">
        {order.map((id, i) => {
          const m = info(id);
          return (
            <li key={id} {...follow(id)} style={labStyle(m)}>
              <span className="num">{i + 1}</span>
              <span className="ob-l-name">{m.name}</span>
              <Mark m={m} size={18} />
            </li>
          );
        })}
      </ol>
      <svg viewBox={`0 0 100 ${n * row}`} preserveAspectRatio="none" aria-hidden="true">
        {order.map((id, i) => (
          <path
            key={id}
            d={slopePath((i + 0.5) * row, ((eased[id] ?? i) + 0.5) * row)}
            data-state={lineState(ranked, i, at.get(id) ?? i)}
            data-followed={followed === id || undefined}
            style={labStyle(info(id))}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <div className="ob-right" role="list" aria-label="Best fit">
        {ids.map((id) => {
          const place = at.get(id) ?? 0,
            wanted = order.indexOf(id),
            m = info(id),
            same = place === wanted;
          return (
            <div
              key={id}
              role="listitem"
              aria-posinset={place + 1}
              aria-setsize={n}
              data-model={id}
              {...follow(id)}
              style={labStyle(m, { transform: `translateY(${place * row}px)` })}
            >
              <Mark m={m} size={18} />
              <span className="ob-r-name">{m.name}</span>
              <span className="num ob-score">{scores.get(id)?.toFixed(1) ?? "–"}</span>
              <span
                className="ob-wanted num"
                data-matched={(ranked && same) || undefined}
                title={`You put ${m.name} at ${wanted + 1}`}
              >
                {!ranked ? "" : same ? "✓" : `#${wanted + 1}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
