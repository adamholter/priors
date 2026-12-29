"use client";
import { useMemo } from "react";
import {
  IconBuilding,
  IconChartBar,
  IconCoin,
  IconHeart,
  IconMessageReport,
  IconMoon,
  IconSun,
  IconUser,
} from "@tabler/icons-react";
import { PAGES, type Icon } from "../SiteSearch";
import { useTheme } from "../Theme";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { labPath } from "@/lib/lab-path";
import { boardFit, boardOrder, type Catalog } from "@/lib/search-catalog";
import { nameFit, type SearchModel } from "@/lib/search-needs";
import { latinLayout, searchNames, siteQuery } from "@/lib/site-search";

export const modelPath = (id: string) => `/models/${encodeURIComponent(id)}`;
export interface NameHit {
  key: string;
  group: "Models" | "Labs" | "Benchmarks" | "People" | "Plans" | "Pages" | "Actions";
  label: string;
  /** How well it fits, 1 to 5. */ fit: number;
  meta?: string;
  icon: Icon;
  model?: SearchModel;
  labId?: string;
  benchmarkId?: string;
  href?: string;
  run?: () => void;
}
export type NameHits = NameHit[] & { /** Only close to what was typed: a typo away. */ loose?: true };

const ranked = <T>(items: T[], score: (x: T) => number, tie: (a: T, b: T) => number) =>
  items
    .map((x) => [x, score(x)] as const)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1] || tie(a[0], b[0]));

/**
 * Everything on the site by name, in groups. Three passes, each only when the one before found nothing but actions: exact, as typed on a
 * Russian keyboard by mistake ("куыу" is "rese"), then a typo. A model in the current ranking comes before others that fit as well, and
 * once one of those fits, older versions nobody has scored are left out. Of benchmarks that fit alike, the current one that measured most of today's models leads.
 */
export function useNameHits(catalog: Catalog | null, q: string): NameHits {
  const { dark, setMode } = useTheme(),
    query = q.trim();
  return useMemo((): NameHits => {
    const actions: (NameHit & { words: string })[] = [
      {
        key: "a:theme",
        group: "Actions",
        fit: 1,
        label: dark ? "Switch to light mode" : "Switch to dark mode",
        icon: dark ? IconSun : IconMoon,
        run: () => setMode(dark ? "light" : "dark"),
        words: "theme dark light mode",
      },
      {
        key: "a:support",
        group: "Actions",
        fit: 1,
        label: "Support Priors",
        icon: IconHeart,
        href: "/support",
        words: "donate support",
      },
      {
        key: "a:report",
        group: "Actions",
        fit: 1,
        label: "Report a bug or request a benchmark",
        icon: IconMessageReport,
        href: "/request",
        words: "bug report request feedback",
      },
    ];
    const page = (p: (typeof PAGES)[number], fit: number): NameHit => ({
      key: `p:${p.href}`,
      group: "Pages",
      fit,
      label: p.label,
      icon: p.icon,
      href: p.href,
    });
    if (!query) return PAGES.slice(0, 5).map((p) => page(p, 1));
    const find = (match: ReturnType<typeof siteQuery>): NameHit[] => {
      let models = catalog
        ? ranked(
            catalog.models,
            (m) => nameFit(match, m),
            (a, b) => Number(!!a.old) - Number(!!b.old) || (a.rank ?? 1e4) - (b.rank ?? 1e4),
          )
        : [];
      const exact = models.filter(([m]) => match(m.names) >= 5),
        rest = models.filter((x) => !exact.includes(x));
      if (models.some(([m]) => m.rank))
        models = [
          ...exact,
          ...rest.filter(([m]) => m.rank),
          ...rest
            .filter(([m]) => !m.rank && m.score != null)
            .sort((a, b) => b[0].score! - a[0].score!)
            .slice(0, 3),
        ];
      return [
        ...models
          .slice(0, 6)
          .map(([m, fit]): NameHit => ({
            key: `m:${m.id}`,
            group: "Models",
            fit,
            label: m.name,
            model: m,
            labId: m.labId,
            icon: IconChartBar,
            href: modelPath(m.id),
          })),
        ...(catalog
          ? [
              ...ranked(
                catalog.labs,
                (l) => match(l.names),
                (a, b) => (a.rank ?? 1e4) - (b.rank ?? 1e4),
              )
                .slice(0, 3)
                .map(([l, fit]): NameHit => ({
                  key: `l:${l.id}`,
                  group: "Labs",
                  fit,
                  label: l.name,
                  labId: l.id,
                  meta: l.rank ? `#${l.rank}` : undefined,
                  icon: IconBuilding,
                  href: labPath(l.id),
                })),
              ...ranked(catalog.benchmarks, (b) => boardFit(match, b), boardOrder)
                .slice(0, 5)
                .map(([b, fit]): NameHit => ({
                  key: `b:${b.id}`,
                  group: "Benchmarks",
                  fit,
                  label: b.name,
                  benchmarkId: b.id,
                  meta: b.category,
                  icon: IconChartBar,
                  href: benchmarkPath(b.id),
                })),
              ...ranked(
                catalog.people,
                (p) => match(p.names),
                (a, b) => a.name.length - b.name.length,
              )
                .slice(0, 3)
                .map(([p, fit]): NameHit => ({
                  key: `u:${p.handle}`,
                  group: "People",
                  fit,
                  label: p.name,
                  meta: `@${p.handle}`,
                  icon: IconUser,
                  href: `/${p.handle}`,
                })),
              ...ranked(
                catalog.plans,
                (p) => match(p.names),
                (a, b) => a.plan.length - b.plan.length,
              )
                .slice(0, 3)
                .map(([p, fit]): NameHit => ({
                  key: `s:${p.plan}`,
                  group: "Plans",
                  fit,
                  label: p.plan,
                  meta: p.sellerName,
                  icon: IconCoin,
                  href: `/subsidies?seller=${encodeURIComponent(p.seller)}&plan=${encodeURIComponent(p.plan)}`,
                })),
            ]
          : []),
        ...ranked(
          PAGES,
          (p) => match(searchNames(p.label, p.aka, p.aka && `${p.label} ${p.aka}`)),
          () => 0,
        )
          .slice(0, 4)
          .map(([p, fit]) => page(p, fit)),
        ...actions.filter((a) => match(searchNames(a.label, a.words))),
      ];
    };
    const found = (h: NameHit[]) => h.some((x) => x.group !== "Actions"),
      strict = find(siteQuery(query));
    if (found(strict)) return strict;
    const latin = latinLayout(query),
      swapped = latin !== query ? find(siteQuery(latin)) : [];
    return found(swapped) ? swapped : Object.assign(find(siteQuery(latin, { loose: true })), { loose: true as const });
  }, [catalog, query, dark, setMode]);
}
