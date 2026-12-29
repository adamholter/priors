import { createContext, useEffect, useMemo, useRef, useState } from "react";
import type { IndexConfig, RankedVariant } from "@/engine";
import { displayedRanks } from "@/lib/ranking-rows";

type Movement = { ranks: Map<string, number>; fading: boolean };
export const RankMovement = createContext<Movement | null>(null);

/** Compare with the start of the drag, even if the pointer stops moving midway. */
export function useRankMovement(active: IndexConfig, rows: RankedVariant[], all: boolean) {
  const drag = useRef<RankedVariant[] | null>(null);
  const [held, setHeld] = useState<number | string | null>(null);
  const [edit, setEdit] = useState<{ config: IndexConfig; before: RankedVariant[] } | null>(null);
  const [fading, setFading] = useState(false);
  const begin = (input: number | string) => {
    if (drag.current) return;
    setEdit(null);
    drag.current = rows;
    setHeld(input);
  };
  useEffect(() => {
    if (held === null) return;
    const end = () => {
      drag.current = null;
      setHeld(null);
    };
    const stop = new AbortController(),
      options = { signal: stop.signal, capture: true };
    if (typeof held === "number") {
      const release = (e: PointerEvent) => {
        if (e.pointerId === held) end();
      };
      window.addEventListener("pointerup", release, options);
      window.addEventListener("pointercancel", release, options);
    } else {
      window.addEventListener(
        "keyup",
        (e) => {
          if (e.key === held) end();
        },
        options,
      );
    }
    window.addEventListener("blur", end, { signal: stop.signal });
    return () => stop.abort();
  }, [held]);
  const record = (config: IndexConfig) => {
    if (config.weights === active.weights) return;
    setFading(false);
    setEdit({ config, before: drag.current ?? rows });
  };
  useEffect(() => {
    if (!edit || held !== null) return;
    const fade = setTimeout(() => setFading(true), 1800);
    const clear = setTimeout(() => setEdit(null), 2100);
    return () => {
      clearTimeout(fade);
      clearTimeout(clear);
    };
  }, [edit, held]);
  const before = edit?.config === active ? edit.before : null;
  const ranks = useMemo(() => before && displayedRanks(before, all), [before, all]);
  return { begin, record, value: ranks && { ranks, fading } };
}
