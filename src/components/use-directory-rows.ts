import { startTransition, useEffect, useState, useSyncExternalStore } from "react";
import { leaving } from "./nav-progress";

const visited = new Set<string>();
const subscribe = () => () => {};

/** Keep all server-rendered links through hydration and restore full lists on Back. A link click
 * starts at the top even on a repeat visit, so show the first screen before filling in the rest. */
export function useDirectoryRows<T>(name: string, rows: T[]) {
  const navigating = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [first, setFirst] = useState(() => navigating && (!visited.has(name) || leaving()));
  useEffect(() => {
    visited.add(name);
    if (!first) return;
    const frame = requestAnimationFrame(() => startTransition(() => setFirst(false)));
    return () => cancelAnimationFrame(frame);
  }, [name, first]);
  if (!first) return rows;
  // Models has the shorter rows in both layouts. The header and filters leave
  // a few extra rows below the fold without mounting a second screen on phones.
  const rowHeight = window.innerWidth <= 800 ? 60 : 42;
  return rows.slice(0, Math.max(1, Math.ceil(window.innerHeight / rowHeight)));
}
