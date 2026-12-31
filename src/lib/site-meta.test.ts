import { describe, expect, it } from "vitest";
import { TOPICS, topicPath } from "@/app/docs/topics";
import { MAP_HREFS } from "@/components/sitemap/pages";
import { benchmarkJsonLd, homeJsonLd, labJsonLd, modelJsonLd, profileJsonLd, serializeJsonLd } from "./json-ld";
import { BUILDER_DESCRIPTION, HOME_TITLE, pageMeta, SITEMAP_ROUTES, SITE_DESCRIPTION, SITE_NAME } from "./site-meta";

describe("site SEO metadata", () => {
  it("leads the homepage title and description with Priors, not Artificial Analysis", () => {
    expect(HOME_TITLE.startsWith(SITE_NAME)).toBe(true);
    expect(HOME_TITLE.length).toBeLessThanOrEqual(60);
    expect(SITE_DESCRIPTION.startsWith(SITE_NAME)).toBe(true);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
    for (const text of [HOME_TITLE, SITE_DESCRIPTION, BUILDER_DESCRIPTION]) {
      expect(text).not.toMatch(/artificial analysis/i);
      expect(text).not.toContain("—");
    }
  });

  it("uses absolute title only when asked, while keeping Open Graph and Twitter in sync", () => {
    const home = pageMeta({ title: HOME_TITLE, absoluteTitle: true, description: SITE_DESCRIPTION, path: "/" });
    expect(home.title).toEqual({ absolute: HOME_TITLE });
    expect(home.openGraph?.title).toBe(HOME_TITLE);
    expect(home.twitter?.title).toBe(HOME_TITLE);

    const sub = pageMeta({ title: "AI models directory", path: "/models" });
    expect(sub.title).toBe("AI models directory");
    expect(sub.alternates?.canonical).toBe("/models");
  });

  it("includes every public page from the visual sitemap except /builder (canonicalized to /)", () => {
    const paths = new Set<string>([...SITEMAP_ROUTES.map(([p]) => p), ...TOPICS.map((t) => topicPath(t.id))]);
    expect(paths.has("/")).toBe(true);
    expect(paths.has("/builder")).toBe(false);
    const missing = MAP_HREFS.filter((h) => h !== "/builder" && !paths.has(h));
    expect(missing).toEqual([]);
  });
});

describe("JSON-LD structured data", () => {
  it("declares Priors and Priors AI on the home WebSite and Organization graph", () => {
    const graph = homeJsonLd()["@graph"] as Record<string, unknown>[];
    const site = graph.find((n) => n["@type"] === "WebSite");
    expect(site?.name).toBe("Priors");
    expect(site?.alternateName).toEqual(["Priors AI", "mypriors.com"]);
    expect(graph.some((n) => n["@type"] === "Organization")).toBe(true);
  });

  it("escapes < characters to prevent closing the script tag and drops non-http links", () => {
    const raw = serializeJsonLd(
      profileJsonLd({
        handle: "alice",
        displayName: "Alice </script>",
        bio: "<b>hi</b>",
        description: "desc",
        avatarUrl: "javascript:alert(1)",
      }),
    );
    expect(raw).not.toContain("<");
    const parsed = JSON.parse(raw);
    expect(parsed["@type"]).toBe("ProfilePage");
    expect(parsed.mainEntity.image).toBeUndefined();
    expect(
      benchmarkJsonLd({ path: "/benchmarks/x", name: "X", description: "d", sourceUrl: "javascript:void(0)" })[
        "@graph"
      ],
    ).toEqual(expect.arrayContaining([expect.objectContaining({ "@type": "Dataset", isAccessibleForFree: true })]));
    expect(
      modelJsonLd({ id: "m1", name: "M1", description: "d", labName: "Lab", labPath: "/labs/lab" })["@graph"],
    ).toHaveLength(2);
    expect(labJsonLd({ name: "Lab", path: "/labs/lab", description: "d" })["@graph"]).toHaveLength(2);
  });
});
