"use client";
import type { ReactNode } from "react";
import { useNearView } from "./use-near-view";

/** A chart that only exists while it is near the screen (a hidden tab is not); the same height either way, so nothing jumps. */
export function NearView({ height, children }: { height: number; children: ReactNode }) {
  const [ref, near] = useNearView<HTMLDivElement>();
  return (
    <div ref={ref} style={{ minHeight: height }}>
      {near && children}
    </div>
  );
}
