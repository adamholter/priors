"use client";
import { IconSearch } from "@tabler/icons-react";
import { openSiteSearch } from "./SiteSearch";

/** The site search, drawn as the page's main control. */
export function BigSearch({ label }: { label: string }) {
  return <button type="button" className="stg-bigsearch" onClick={() => openSiteSearch()}><IconSearch size={20} stroke={1.6} aria-hidden="true" /><span>{label}</span></button>;
}
