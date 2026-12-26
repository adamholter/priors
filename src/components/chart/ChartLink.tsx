"use client";
import { useEffect, type RefObject } from "react";
import { anchorOf } from "@/lib/metrics";
import type { ChartHidden } from "./chart-visibility";

export { anchorOf };

/** Chart-view params carried by deep links: `cv=bars|scatter` when it differs from the chart default, `cm=` for effort mode. */
/** `extra`: chart-specific params (e.g. the radar's rm/rs); undefined values are removed from the link. */
export interface ChartLinkParams { cv?: "bars" | "scatter"; cm?: "best" | "all"; cs?: "log" | "linear"; ls?: number; hidden?: ChartHidden; extra?: Record<string, string | undefined> }

/** Mirroring only sets — never deletes — so a linked panel's own init pass can still read cv/cm. */
function mirrorParams(url: URL, id: string, params?: ChartLinkParams) {
  url.searchParams.set("c", id);
  url.hash = id;
  if (params?.cv) url.searchParams.set("cv", params.cv);
  if (params?.cm) url.searchParams.set("cm", params.cm);
  if (params?.cs) url.searchParams.set("cs", params.cs);
  for (const [key, value] of Object.entries(params?.extra ?? {})) if (value) url.searchParams.set(key, value);
}

/** The chart id in a URL's #fragment. A fragment that does not decode ("#50%") names no chart, and must not take the page down. */
export function hashId(url: URL) {
  try { return decodeURIComponent(url.hash.slice(1)); } catch { return url.hash.slice(1); }
}

/** True once when the page loads (or the hash changes) pointing at `id`. */
export function useHashTarget(id: string | undefined, onHit?: () => void, params?: RefObject<ChartLinkParams | undefined>) {
  useEffect(() => {
    if (!id) return;
    const check = () => {
      const url = new URL(window.location.href), hash = hashId(url);
      if (hash ? hash !== id : url.searchParams.get("c") !== id) return;
      // Crawlers never see the #fragment; mirror it into ?c= so a copied address-bar link previews this chart.
      if (url.searchParams.get("c") !== id || !hash || params) { mirrorParams(url, id, params?.current); window.history.replaceState(null, "", url.toString()); }
      onHit?.();
      // Charts render after hydration and shift layout; scroll once they have settled.
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 450);
    };
    check();
    addEventListener("hashchange", check);
    return () => removeEventListener("hashchange", check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}
