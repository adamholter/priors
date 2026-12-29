import type { ProfileTheme, Section } from "../../../convex/validators";
import type { RawRow, Snapshot } from "@/data/types";
import type { IndexConfig } from "@/engine";
import { withoutPristineDefault } from "@/lib/default-index";

/** Stored shapes come from the Convex validators, so the page and the database can't disagree. */
export type { Section };
export interface Profile {
  _id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  socials?: { label: string; url: string }[];
  indices: IndexConfig[];
  sections: Section[];
  theme?: ProfileTheme;
  imports?: { benchmark: Snapshot["benchmarks"][0]; rows: RawRow[] }[];
}

/** A page whose owner has an index of their own does not show the untouched default beside it. */
export function tidyProfile(profile: Profile): Profile {
  const indices = withoutPristineDefault(profile.indices);
  if (indices.length === profile.indices.length) return profile;
  const ids = new Set(indices.map((i) => i.id));
  return { ...profile, indices, sections: profile.sections.filter((s) => !s.indexId || ids.has(s.indexId)) };
}

/** The same index, or one that was only renamed. */
export const sameButName = (a: IndexConfig, b: IndexConfig) =>
  a === b ||
  [...new Set([...Object.keys(a), ...Object.keys(b)] as (keyof IndexConfig)[])].every(
    (k) => k === "name" || Object.is(a[k], b[k]),
  );

/** Runs `make` for each index of a page, and again only for an index that changed since the last call. A name is in no score: `rename` puts a new one on the result there is. */
export function perIndex<T>(make: (i: IndexConfig) => T, rename: (made: T, i: IndexConfig) => T = (made) => made) {
  let kept = new Map<IndexConfig, T>();
  const madeFor = (i: IndexConfig) => {
    if (kept.has(i)) return kept.get(i)!;
    const was = [...kept.keys()].find((k) => sameButName(k, i));
    return was ? rename(kept.get(was)!, i) : make(i);
  };
  return (indices: IndexConfig[]) => {
    kept = new Map(indices.map((i) => [i, madeFor(i)]));
    return new Map(indices.map((i) => [i.id, kept.get(i)!]));
  };
}

/** Owner CSS: their page, their rules — but block style-tag breakout and JS URLs. */
export function sanitizeCss(css: string) {
  return css
    .replace(/<\//g, "<\\/")
    .replace(/expression\s*\(|javascript\s*:/gi, "blocked")
    .slice(0, 10_000);
}
