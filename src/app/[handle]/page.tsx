import { preload } from "react-dom";
import { ConvexHttpClient } from "convex/browser";
import { framedSize, linkFrame } from "@/lib/og-chart";
import { RADAR_PARAM_KEYS } from "@/components/chart/radar-view";
import { cache } from "react";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import type { Metadata } from "next";
import { api } from "../../../convex/_generated/api";
import { loadSnapshot } from "@/data/load";
import { mergeImports } from "@/lib/import";
import type { Profile } from "@/components/page/IndexPage";
import { ProfileLoader } from "@/components/page/ProfileLoader";
import { JsonLd } from "@/components/JsonLd";
import { PageTransition } from "@/components/PageTransition";
import { computeIndex, PAGE_VIEW, rankingRows } from "@/engine";
import { profileJsonLd } from "@/lib/json-ld";
import { prettyQuery } from "@/lib/url";
import { findTab } from "@/lib/page-layout";
import { indexSummary, pageMeta, previewText } from "@/lib/site-meta";
import { onCurrentAA } from "@/data/aa-index";
import type { Snapshot } from "@/data/types";
import { linkedHighlights, linkedViews } from "@/lib/highlight-link";
import { chartTitle } from "@/lib/metrics";
import { resolveProfileChart } from "@/lib/profile-chart";
import { isPreviewBot, PreviewPage } from "@/lib/link-preview";

export const dynamic = "force-dynamic";

// These guesses reached the 404 page. A published profile has priority, including one claimed later.
const aliases = new Map([
  ...[
    "subsidy",
    "subsidies**",
    "subsidization",
    "subsidisation",
    "subsidized",
    "subsidize",
    "subscription",
    "plan",
    "plans",
    "plan-subsidies",
    "pricing",
  ].map((s) => [s, "subsidies"] as const),
  ["data", "builder"],
  ["charts", "builder"],
  ["cost", "builder"],
  ["usage", "builder"],
  ["home", ""],
  ["api", "tools"],
  ["methods", "methods/scoring"],
  ["methodology", "methods/scoring"],
  ["scoring", "methods/scoring"],
  ["priorbench", "priorsbench"],
]);

const getProfile = cache(async function getProfile(handle: string): Promise<Profile | null> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return null;
  const [saved, snapshot] = await Promise.all([
    new ConvexHttpClient(url).query(api.profiles.byHandle, { handle }) as Promise<Profile | null>,
    loadSnapshot(),
  ]);
  return saved && snapshot ? { ...saved, indices: saved.indices.map((i) => onCurrentAA(snapshot, i)) } : saved;
});
// Metadata, the page and its description ask for the same merge and the same words: one of each per request. Never kept longer, so an owner's edit shows on the next load.
const mergeOnce = cache(mergeImports),
  summaryOnce = cache(indexSummary);

function profileWithLink(p: Profile, sp: Record<string, string | string[] | undefined>): Profile {
  // A link that opens the editor never applies its overrides: the editor autosaves what it shows, so a link must not be able to change the page.
  if (sp.edit === "1") return p;
  const query = new URLSearchParams();
  for (const key of ["hi", "hl", "hv"]) if (typeof sp[key] === "string") query.set(key, sp[key]);
  return { ...p, indices: linkedViews(linkedHighlights(p.indices, query), query) };
}

/** The words of a link preview: whose page, which index and chart, and who leads it today. */
function profileCard(p: Profile, sp: Record<string, string | string[] | undefined>, snapshot: Snapshot | null) {
  const chart = resolveProfileChart(p, typeof sp.c === "string" ? sp.c : undefined);
  const index = findTab(p.indices, typeof sp.hi === "string" ? sp.hi : undefined) ?? p.indices[0];
  const metric = chartTitle(chart, shareQuery(sp));
  const sub = [index && index !== p.indices[0] ? index.name : undefined, metric].filter(Boolean);
  const title = sub.length ? [p.displayName, ...sub].join(" · ") : `${p.displayName}'s AI rankings`;
  const summary = index && snapshot ? summaryOnce(mergeOnce(snapshot, p.imports ?? []).snapshot, index) : undefined;
  const description = previewText([
    p.bio,
    summary
      ? `${index.name}: ${summary}`
      : `${p.indices.map((i) => i.name).join(", ")}: a personal AI model index on Priors`,
  ]);
  return { chart, index, title, description };
}

function fullHandleHref(handle: string, sp: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    for (const item of Array.isArray(value) ? value : typeof value === "string" ? [value] : []) query.append(key, item);
  }
  return `/${handle}${query.size ? `?${prettyQuery(query)}` : ""}`;
}
function shareQuery(sp: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  for (const key of [
    "c",
    "cv",
    "cm",
    "cs",
    "ls",
    "ch",
    "cf",
    "fx",
    "cb",
    "xe",
    "xs",
    "xv",
    "pv",
    "scheme",
    "hl",
    "hi",
    "hv",
    ...RADAR_PARAM_KEYS,
  ]) {
    const value = sp[key];
    for (const item of Array.isArray(value) ? value : typeof value === "string" ? [value] : []) query.append(key, item);
  }
  return query;
}
function shareHref(handle: string, sp: Record<string, string | string[] | undefined>) {
  const query = shareQuery(sp);
  return `/${handle}${query.size ? `?${prettyQuery(query)}` : ""}`;
}

export async function generateMetadata({ params, searchParams }: PageProps<"/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const sp = await searchParams;
  const saved = await getProfile(handle);
  if (!saved) return { title: "Page not found" };
  const p = profileWithLink(saved, sp);
  const { chart, index, title, description } = profileCard(p, sp, await loadSnapshot());
  // The view and look the chart was copied with (`xe` screenshot editor, `xs` plot size, `cf` all models, `scheme`), so the preview is that image.
  const viewParams = ["cv", "cm", "cs", "ls", "cf", "fx", "cb", "xe", "xs", "xv", "pv", "scheme"]
    .map((key) => (typeof sp[key] === "string" ? `&${key}=${encodeURIComponent(sp[key] as string)}` : ""))
    .join("");
  const size = framedSize(
    chart
      ? linkFrame(
          new URLSearchParams(
            Object.entries({ c: chart, xe: sp.xe, xs: sp.xs }).filter(
              (e): e is [string, string] => typeof e[1] === "string",
            ),
          ),
        )
      : undefined,
  );
  const radarQuery = RADAR_PARAM_KEYS.map((key) =>
    typeof sp[key] === "string" ? `&${key}=${encodeURIComponent(sp[key] as string)}` : "",
  ).join("");
  const viewIndexParam = typeof sp.hv === "string" ? `&hv=${encodeURIComponent(sp.hv)}` : "";
  const hiddenParams = (Array.isArray(sp.ch) ? sp.ch : typeof sp.ch === "string" ? [sp.ch] : [])
    .map((value) => `&ch=${encodeURIComponent(value)}`)
    .join("");
  // `v` gives every saved version of the page its own image address, so a cached preview never outlives an edit.
  const v = Math.round((p as { updatedAt?: number }).updatedAt ?? 0);
  // A link to a chart, a selection or another tab unfurls as that index; the plain page link as the first.
  // The image names the page and the index instead of spelling the index out, which keeps its address short.
  const canonical = saved.handle;
  const image =
    (chart || typeof sp.hl === "string" || typeof sp.hv === "string" || index !== p.indices[0]) && index
      ? {
          url: `/og?handle=${canonical}&hi=${encodeURIComponent(index.id)}${typeof sp.hl === "string" ? `&hl=${encodeURIComponent(sp.hl)}` : ""}${chart ? `&c=${encodeURIComponent(typeof sp.c === "string" ? sp.c : chart)}` : ""}${viewParams}${viewIndexParam}${radarQuery}${hiddenParams}&v=${v}`,
          ...size,
          alt: title,
        }
      : { url: `/${canonical}/opengraph-image?v=${v}`, width: 1200, height: 630, alt: title };
  return pageMeta({
    title,
    description,
    path: `/${canonical}`,
    share: shareHref(canonical, sp),
    image,
    type: "profile",
  });
}

export default async function Page({ params, searchParams }: PageProps<"/[handle]">) {
  const { handle } = await params;
  const sp = await searchParams;
  const saved = await getProfile(handle);
  if (!saved) {
    const name = handle.toLowerCase(),
      alias = aliases.get(name);
    if (alias !== undefined)
      redirect((fullHandleHref(alias, sp) + (name === "cost" || name === "usage" ? `#${name}` : "")) as "/");
    notFound();
  }
  // Canonicalize mixed-case handles (e.g. /AdamHolter -> /adamholter) so SEO and analytics stay unified.
  if (saved.handle !== handle) permanentRedirect(fullHandleHref(saved.handle, sp) as "/");
  const p = profileWithLink(saved, sp);
  const snap = await loadSnapshot();
  if (await isPreviewBot()) {
    // Link-preview crawlers cap response size — give them the tags plus a tiny body, not the app.
    const { title, description } = profileCard(p, sp, snap);
    return <PreviewPage title={title} description={description} href={shareHref(handle, sp)} />;
  }
  // An error is never stored. A 404 would be, and the CDN would keep it.
  if (!snap) throw new Error("No model data");
  const { snapshot } = mergeOnce(snap, p.imports ?? []);
  const tab = typeof sp.hi === "string" ? sp.hi : undefined;
  const open = findTab(p.indices, tab) ?? p.indices[0];
  // The index whose selection came from the link: its share link has to keep spelling that selection out.
  const linkedHighlight = typeof sp.hl === "string" && sp.edit !== "1" ? open?.id : undefined;
  // Likewise the index whose display settings (hidden models and so on) came from the link.
  const linkedView = typeof sp.hv === "string" && sp.edit !== "1" ? open?.id : undefined;
  const leaders = open
    ? rankingRows(computeIndex(snapshot, { ...open, variants: "all" }, PAGE_VIEW).ranked, open)
        .slice(0, 10)
        .map((r) => ({ id: r.model.id, name: r.model.name, score: r.score }))
    : [];
  const { description } = profileCard(p, sp, snap);
  // Starts the data with the page instead of after its scripts have run. The address has to match the loader's fetch exactly.
  // Search bots also get this lightweight SSR view (~65 KB) instead of serializing the 13 MB snapshot into HTML.
  preload(`/api/snapshot?view=core&packed=2&version=${encodeURIComponent(snapshot.generatedAt)}`, {
    as: "fetch",
    crossOrigin: "anonymous",
  });
  return (
    <>
      <JsonLd
        data={profileJsonLd({
          handle: p.handle,
          displayName: p.displayName,
          bio: p.bio,
          description,
          avatarUrl: p.avatarUrl,
        })}
      />
      <PageTransition>
        <ProfileLoader
          key={`${p.handle}-${snapshot.generatedAt}`}
          profile={p}
          version={snapshot.generatedAt}
          edit={sp.edit === "1"}
          tab={tab}
          linkedHighlight={linkedHighlight}
          linkedView={linkedView}
          leaders={leaders}
        />
      </PageTransition>
    </>
  );
}
