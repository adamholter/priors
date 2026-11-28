"use client";
import { useEffect } from "react";
import { labLogo } from "@/data/lab-logos";

const warmed = new Set<string>();

/**
 * Fetches the logos of these labs while the browser is idle, so a list that mounts more rows later ("Show all", a menu of labs) paints
 * them at once from cache instead of showing empty boxes that fill in. Each file is requested once per page life.
 */
export function useLogoWarmup(labIds: Iterable<string>) {
  const key = [...new Set(labIds)].sort().join(",");
  useEffect(() => {
    const files = key.split(",").map((id) => labLogo(id)?.file).filter((f): f is string => !!f && !warmed.has(f));
    if (!files.length) return;
    const run = () => { for (const f of files) { warmed.add(f); const img = new Image(); img.decoding = "async"; img.src = `/logos/${f}`; } };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void });
    if (idle.requestIdleCallback) { const id = idle.requestIdleCallback(run); return () => idle.cancelIdleCallback?.(id); }
    const t = window.setTimeout(run, 300);
    return () => window.clearTimeout(t);
  }, [key]);
}
