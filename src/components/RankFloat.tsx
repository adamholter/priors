"use client";
import Link from "next/link";
import { IconArrowsSort } from "@tabler/icons-react";
import { track } from "@/lib/analytics";

/**
 * Rank models: a floating button in the bottom-right corner, on every page that has the site header (not on /rank itself). It won a 50/50
 * test against a header link (2026-11-27 to 11-29; no significant difference, so the corner, which frees the header). CSS puts it beside
 * the assistant's button where that is on the page, and hides it while its panel is open.
 */
export function RankFloat() {
  return <Link href="/rank" prefetch={false} className="rank-float" aria-label="Rank models" onClick={() => track("rank_cta_clicked")}>
    <IconArrowsSort size={18} stroke={1.75} aria-hidden="true" /><span>Rank models</span>
  </Link>;
}
