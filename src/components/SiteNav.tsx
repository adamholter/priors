"use client";
import { cachedCoreSnapshot } from "./snapshot-cache";
import { useLogoWarmup } from "./use-logo-warmup";
import { WarmLink } from "./WarmLink";
import { useEffect, useState } from "react";

import { SITE_PLACES, type SiteId as Id } from "./site-places";
import { openSiteSearch } from "./SiteSearch";
import { IconSearch } from "@tabler/icons-react";

/**
 * Site-level links: the data, the model and benchmark directories, and published pages. `SiteNav` is the row beside the wordmark; each
 * has an icon (from 1024px; narrower headers have no room) and the page you are on is filled. `PhoneTabs` is the phone's bar at the
 * bottom of the window: the same four places and Search. Rank models is not here: it is the header's blue button (`RankButton`).
 */
const NAV_PLACES = SITE_PLACES.filter((p) => p.id !== "rank");
/**
 * Fetches Models and Benchmarks, rows and code, once a page has settled, so the first click finds them ready. Data waits until its dataset is in
 * the tab. Not on a slow or metered connection. The other links wait for a pointer (`WarmLink`).
 */
function useWarmNavigation(current?: Id) {
  const [ready, setReady] = useState<"directories" | "all">();
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (!["/", "/builder", "/models", "/benchmarks"].includes(location.pathname)) return;
    if (
      !current ||
      document.visibilityState !== "visible" ||
      connection?.saveData ||
      /2g|3g/.test(connection?.effectiveType ?? "")
    )
      return;
    const warm = () => setReady(cachedCoreSnapshot() ? "all" : "directories");
    if (window.requestIdleCallback) {
      // On the data page this starts under the preview, before the editor mounts: its chart then keeps the page busy for seconds.
      const idle = window.requestIdleCallback(warm, { timeout: 200 });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = setTimeout(warm, 300);
    return () => clearTimeout(timer);
  }, [current]);
  // Models lists every lab, by logo.
  useLogoWarmup(ready === "all" ? (cachedCoreSnapshot()?.labs.map((l) => l.id) ?? []) : []);
  // An unspecified Link policy still requests partial route data on sight. These
  // dynamic pages have no loading boundary. Leave the other links to WarmLink.
  return (id: Id) =>
    id !== current && (id === "builder" ? ready === "all" : !!ready && (id === "models" || id === "benchmarks"));
}

export function SiteNav({ current }: { current?: Id }) {
  const prefetch = useWarmNavigation(current);
  return (
    <nav aria-label="Site" className="flex items-center gap-0.5">
      {NAV_PLACES.map((p) => (
        <WarmLink
          key={p.id}
          href={p.href}
          prefetch={prefetch(p.id)}
          title={p.title}
          aria-current={current === p.id ? "page" : undefined}
          className={`inline-flex items-center gap-1.5 px-1.5 lg:px-2.5 py-1.5 rounded-md text-[13px] whitespace-nowrap no-underline ${current === p.id ? "text-ink bg-hair-2" : "text-ink-2 hover:text-ink hover:bg-hair-2/60"}`}
        >
          <p.icon size={16} stroke={1.6} aria-hidden="true" className="max-lg:hidden" />
          {p.label}
        </WarmLink>
      ))}
    </nav>
  );
}

/** Headroom: the bar slides away while you scroll down and comes back as soon as you scroll up. It also shows at the page's top and end. */
function useScrolledAway() {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY,
        dy = y - lastY;
      lastY = y;
      if (y <= 48 || y + window.innerHeight >= document.documentElement.scrollHeight - 4) setAway(false);
      else if (Math.abs(dy) > 3) setAway(dy > 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return away;
}

/** The phone's bottom bar (`.site-tabs` in globals.css, which also moves anything else at the bottom of the window above it). */
export function PhoneTabs({ current }: { current?: Id }) {
  const away = useScrolledAway();
  const prefetch = useWarmNavigation(current);
  return (
    <nav aria-label="Site" className="site-tabs" data-away={away || undefined}>
      {NAV_PLACES.map((p) => (
        <WarmLink
          key={p.id}
          href={p.href}
          prefetch={prefetch(p.id)}
          aria-current={current === p.id ? "page" : undefined}
        >
          <p.icon size={21} stroke={current === p.id ? 2.1 : 1.6} aria-hidden="true" />
          {p.short}
        </WarmLink>
      ))}
      <button type="button" onClick={() => openSiteSearch()}>
        <IconSearch size={21} stroke={1.6} aria-hidden="true" />
        Search
      </button>
    </nav>
  );
}
