import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FOOT_GROUPS, SITE_PLACES } from "@/components/site-places";
import { MAP_HREFS, SHOT_PAGES, SHOT_THEMES, shotSrc } from "./pages";

describe("sitemap pages", () => {
  it("lists every place the header and footer link to", () => {
    const listed = new Set(MAP_HREFS);
    const linked = [
      ...SITE_PLACES.map((p) => p.href),
      ...FOOT_GROUPS.flatMap((g) => g.links.map((l) => (l === "support" ? "/support" : l.href.split("#")[0]))),
    ].filter((h) => h !== "/sitemap");
    expect(linked.filter((h) => !listed.has(h))).toEqual([]);
  });
  it("has both screenshots of every page and no others (npx tsx scripts/verify/sitemap-shots.mts)", () => {
    const want = SHOT_PAGES.flatMap((p) => SHOT_THEMES.map((t) => shotSrc(p.shot, t).replace("/sitemap/", ""))).sort();
    expect(readdirSync(path.join(process.cwd(), "public/sitemap")).sort()).toEqual(want);
  });
});
