"use client";
import Link from "next/link";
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
/** The two places whose whole page comes down with the click: fetched while the pointer is on its way. */
const linkFor = (id: Id) => (id === "models" || id === "explore" ? WarmLink : Link);
export function SiteNav({ current }: { current?: Id }) {
  return <nav aria-label="Site" className="flex items-center gap-0.5">
    {NAV_PLACES.map((p) => { const L = linkFor(p.id); return <L key={p.id} href={p.href} title={p.title} aria-current={current === p.id ? "page" : undefined}
      className={`inline-flex items-center gap-1.5 px-1.5 lg:px-2.5 py-1.5 rounded-md text-[13px] whitespace-nowrap no-underline ${current === p.id ? "text-ink bg-hair-2" : "text-ink-2 hover:text-ink hover:bg-hair-2/60"}`}>
      <p.icon size={16} stroke={1.6} aria-hidden="true" className="max-lg:hidden" />{p.label}</L>; })}
  </nav>;
}

/** Headroom: the bar slides away while you scroll down and comes back as soon as you scroll up. It also shows at the page's top and end. */
function useScrolledAway() {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY, dy = y - lastY;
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
  return <nav aria-label="Site" className="site-tabs" data-away={away || undefined}>
    {NAV_PLACES.map((p) => { const L = linkFor(p.id); return <L key={p.id} href={p.href} aria-current={current === p.id ? "page" : undefined}>
      <p.icon size={21} stroke={current === p.id ? 2.1 : 1.6} aria-hidden="true" />{p.short}</L>; })}
    <button type="button" onClick={openSiteSearch}><IconSearch size={21} stroke={1.6} aria-hidden="true" />Search</button>
  </nav>;
}
