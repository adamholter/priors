"use client";
import Link from "next/link";
import { IconArrowsSort } from "@tabler/icons-react";
import { track } from "@/lib/analytics";

/**
 * Rank models: the blue button at the right of every header (not on /rank itself). It took over from the floating corner button on
 * 2026-12-05. A narrow phone shows just "Rank", and below 360px (a phone zoomed in) just the arrows, so a signed-in header still fits beside the wordmark.
 */
export function RankButton() {
  return (
    <Link
      href="/rank"
      prefetch={false}
      className="rank-btn"
      aria-label="Rank models"
      onClick={() => track("rank_cta_clicked")}
    >
      <IconArrowsSort size={16} stroke={2} aria-hidden="true" />
      <span className="rank-label">
        Rank<span className="rank-more"> models</span>
      </span>
    </Link>
  );
}
