"use client";
import { useEffect } from "react";
import { labLogo } from "@/data/lab-logos";

/** Every logo asked for this page life, held so the browser keeps it decoded. */
const warmed = new Map<string, HTMLImageElement>();

/**
 * Fetches the logos of these labs while the browser is idle, so a list that mounts more rows later ("Show all", a menu of labs, the Models page)
 * paints them at once from cache instead of showing empty boxes that fill in. A few at a time: each SVG is parsed on the main thread,
 * and a page that has to do that for sixty of them while it renders takes twice as long to appear. Each file is requested once per page life.
 */
export function useLogoWarmup(labIds: Iterable<string>) {
  const key = [...new Set(labIds)].sort().join(",");
  useEffect(() => {
    const files = key
      .split(",")
      .map((id) => labLogo(id)?.file)
      .filter((f): f is string => !!f && !warmed.has(f));
    const later = (run: () => void) =>
      window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 100 }) : window.setTimeout(run, 50);
    let next = 0;
    const run = () => {
      if (!files.length) return;
      for (const f of files.splice(0, 8))
        if (!warmed.has(f)) {
          const img = new Image();
          img.decoding = "async";
          img.src = `/logos/${f}`;
          warmed.set(f, img);
        }
      next = later(run);
    };
    next = later(run);
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(next);
      else window.clearTimeout(next);
    };
  }, [key]);
}
