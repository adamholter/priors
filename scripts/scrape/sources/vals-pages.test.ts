import { describe, expect, it } from "vitest";
import source, { PAGES } from "./vals";
import type { ScrapeContext } from "../../../src/data/types";

// The catalog's shape in VALS' constants bundle (2026-12-22).
const catalog =
  't={"openai/gpt-6-astra":{company:`OpenAI`,country:`United States`,label:`GPT-6 Astra`,release_date:null},"anthropic/claude-opus-5-5":{company:`Anthropic`,country:`United States`,label:`Claude Opus 5.5`,release_date:null}};';

/** Thirteen loader pages; `dplFor` sets the deploy tag each page's island carries. */
function siteFetch(
  dplFor: (slug: string, index: number) => string,
  catalogFor: (dpl: string) => string = () => "constants.CSy66hwD.js",
) {
  const requests: string[] = [];
  const fetchText = async (url: string) => {
    requests.push(url);
    const u = new URL(url);
    const page = u.pathname.match(/^\/benchmarks\/(.+)$/)?.[1];
    if (page) {
      const index = PAGES.findIndex((p) => p.slug === page);
      const dpl = dplFor(page, index);
      const props = JSON.stringify({ benchmarkViewUrl: `/_astro/view_${page}.json` })
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;");
      return `<astro-island component-url="/_astro/BenchmarkViewLoader.tRHhSeDN.js?dpl=${dpl}" props="${props}"></astro-island>`;
    }
    const view = u.pathname.match(/^\/_astro\/view_(.+)\.json$/)?.[1];
    if (view) {
      const def = PAGES.find((p) => p.slug === view)!;
      const metadata = {
        benchmark: def.name,
        slug: def.slug,
        description: "Fixture.",
        benchmark_id: def.slug,
        industry: def.industry,
        version: "1",
        updated: "2026-12-20",
        total_models: 2,
        visible: true,
        models: ["openai/gpt-6-astra", "anthropic/claude-opus-5-5"],
      };
      return JSON.stringify({
        default: {
          metadata,
          tasks: { overall: { "openai/gpt-6-astra": { accuracy: 61 }, "anthropic/claude-opus-5-5": { accuracy: 59 } } },
        },
      });
    }
    const dpl = u.searchParams.get("dpl") ?? "";
    if (u.pathname.startsWith("/_astro/BenchmarkViewLoader."))
      return `import{r as m}from"./BenchmarkView.Ab12Cd34.js?dpl=${dpl}";`;
    if (u.pathname.startsWith("/_astro/BenchmarkView.")) return `import{r as m}from"./${catalogFor(dpl)}?dpl=${dpl}";`;
    if (u.pathname.startsWith("/_astro/constants.")) return catalog;
    throw new Error("Unexpected VALS URL " + url);
  };
  return { fetchText, requests };
}

describe("VALS benchmark pages", () => {
  it("reads one catalog when pages carry different deploy tags for the same catalog file", async () => {
    // Pages unchanged since an earlier deploy keep that deploy's ?dpl= tag (2026-12-21: three tags at once).
    const { fetchText, requests } = siteFetch((_, index) => (index % 2 ? "dpl_old" : "dpl_new"));
    const result = await source.scrape({ fetchText } as ScrapeContext);
    expect(result.benchmarks).toHaveLength(PAGES.length);
    expect(result.rows).toHaveLength(PAGES.length * 2);
    expect(result.rows.map((row) => row.modelLabel)).toContain("Claude Opus 5.5");
    expect(requests.filter((url) => url.includes("/constants."))).toHaveLength(1);
  });

  it("gives each page its own catalog when a deploy changed the catalog file", async () => {
    const { fetchText, requests } = siteFetch(
      (_, index) => (index < 5 ? "dpl_old" : "dpl_new"),
      (dpl) => (dpl === "dpl_old" ? "constants.CbMLK7Bb.js" : "constants.CSy66hwD.js"),
    );
    const result = await source.scrape({ fetchText } as ScrapeContext);
    expect(result.rows).toHaveLength(PAGES.length * 2);
    expect(
      new Set(requests.filter((url) => url.includes("/constants.")).map((url) => new URL(url).pathname)).size,
    ).toBe(2);
  });
});
