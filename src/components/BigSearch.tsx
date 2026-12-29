"use client";
import { IconSearch } from "@tabler/icons-react";
import { usePathname } from "next/navigation";
import { missingPageSearch } from "@/lib/missing-page-search";
import { openSiteSearch } from "./SiteSearch";

/** The site search, drawn as the page's main control. With `fromPath`, a missing model or benchmark address opens it with that name typed. */
export function BigSearch({ label, fromPath }: { label: string; fromPath?: boolean }) {
  const pathname = usePathname();
  const text = fromPath ? missingPageSearch(pathname) : undefined;
  return (
    <button type="button" className="stg-bigsearch" onClick={() => openSiteSearch(text)}>
      <IconSearch size={20} stroke={1.6} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
