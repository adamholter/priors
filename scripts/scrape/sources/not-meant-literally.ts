/**
 * Not Meant Literally (peoplemakethings.com/not-literally, People Make Things, @imodarressi; launched 5 December 2026): 274 moments
 * from real, private calls, 141 not meant as said (jokes, teasing, sarcasm, fake plans) and 133 meant seriously. Each model reads the
 * 12 turns before a moment and says whether the speaker meant it; the labels come from the rest of the call, checked by two AI models.
 *
 * The page publishes no data file: its scripts hold the full table (`const D`: each model's jokes caught and both-weighted score with
 * 95% ranges, and serious lines kept), the display names (`"FULL"`) and the chart's own rows (`const M`). The scrape fails if the
 * table and the chart disagree. Jokes caught is the publisher's main number and the main board; the both-weighted score and serious
 * lines kept are its views. No effort is stated.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { findJsObject } from "../js-literal";

export const NML_ID = "not-meant-literally";
export const NML_BOTH_ID = "not-meant-literally-balanced";
export const NML_SERIOUS_ID = "not-meant-literally-serious";
export const NML_URL = "https://peoplemakethings.com/not-literally/";

interface Entry {
  bal: number;
  lo: number;
  hi: number;
  nl: number;
  nl_lo: number;
  nl_hi: number;
  lit: number;
}

/** The array or object literal that starts right after `lead`, cut by matching brackets (the page's strings in it hold none). */
function literalAfter(html: string, lead: RegExp, what: string): string {
  const m = lead.exec(html);
  if (!m) throw new Error(`Not Meant Literally: the page's ${what} is gone`);
  const from = m.index + m[0].length - 1;
  for (let i = from, depth = 0; i < html.length; i++) {
    if (html[i] === "{" || html[i] === "[") depth++;
    else if ((html[i] === "}" || html[i] === "]") && --depth === 0) return html.slice(from, i + 1);
  }
  throw new Error(`Not Meant Literally: the page's ${what} is cut off`);
}
const read = (literal: string) => findJsObject(`const x = { v: ${literal} }`, ["v"])!.v;

export function parseNml(html: string): { rows: RawRow[]; models: number } {
  const table = read(literalAfter(html, /const D\s*=\s*\{(?=[a-z]+:\{bal:)/, "results table")) as unknown as Record<
    string,
    Entry
  >;
  const names = read(literalAfter(html, /"FULL":\{/, "model names")) as Record<string, string>;
  const chart = new Map(
    (
      read(literalAfter(html, /const M\s*=\s*\[(?=\[")/, "chart rows")) as unknown as [
        string,
        string,
        string,
        number,
        number,
      ][]
    ).map((r) => [r[0], { lit: r[3], nl: r[4] }]),
  );
  const rows: RawRow[] = [];
  for (const [key, e] of Object.entries(table)) {
    const label = names[key],
      drawn = label ? chart.get(label) : undefined;
    if (!label) throw new Error(`Not Meant Literally: no name for "${key}"`);
    if (!drawn || Math.abs(drawn.nl - e.nl) > 0.05 || Math.abs(drawn.lit - e.lit) > 0.05)
      throw new Error(`Not Meant Literally: the table and the chart disagree on ${label}`);
    if (![e.nl, e.bal, e.lit].every((v) => Number.isFinite(v) && v >= 0 && v <= 100))
      throw new Error(`Not Meant Literally: a value out of range for ${label}`);
    const row = (benchmarkId: string, value: number, note: string, ci?: [number, number]): RawRow => ({
      benchmarkId,
      modelLabel: label,
      value,
      ...(ci ? { ci } : {}),
      sourceUrl: NML_URL,
      note,
    });
    rows.push(
      {
        ...row(NML_ID, e.nl, "Share of the 141 moments not meant as said that the model called not meant, 95% range", [
          e.nl_lo,
          e.nl_hi,
        ]),
        details: { bothEqualWeight: e.bal, seriousLinesKept: e.lit },
      },
      row(NML_BOTH_ID, e.bal, "Jokes caught and serious lines kept, averaged, 95% range", [e.lo, e.hi]),
      row(NML_SERIOUS_ID, e.lit, "Share of the 133 serious moments the model called meant"),
    );
  }
  return { rows, models: Object.keys(table).length };
}

export function nmlBenchmarks(): Benchmark[] {
  const shared = {
    sourceId: NML_ID,
    url: NML_URL,
    unit: "percent" as const,
    higherIsBetter: true,
    category: "behavior" as const,
    categories: ["behavior" as const, "reasoning" as const],
    eligibleForDefault: false,
    defaultWeight: 0,
  };
  const about = "Models read the 12 turns before a moment in a real call and say whether the speaker meant it.";
  return [
    {
      ...shared,
      id: NML_ID,
      name: "Not Meant Literally",
      variantLabel: "Jokes caught",
      description: `${about} The share of 141 jokes, teases, sarcasm and fake plans each model caught. From People Make Things; the calls are private.`,
      notice:
        "A model that called every moment a joke would score 100 here. The other views average this with the serious lines it kept, or show those alone.",
    },
    {
      ...shared,
      id: NML_BOTH_ID,
      name: "Not Meant Literally (both, equal weight)",
      shortName: "Not Meant Literally, both",
      variantOf: NML_ID,
      variantLabel: "Both, equal weight",
      description: `${about} The average of the share of jokes caught and the share of serious lines kept, so calling everything a joke does not win. From People Make Things.`,
    },
    {
      ...shared,
      id: NML_SERIOUS_ID,
      name: "Not Meant Literally (serious lines kept)",
      shortName: "Not Meant Literally, serious",
      variantOf: NML_ID,
      variantLabel: "Serious lines kept",
      description: `${about} The share of 133 seriously meant moments each model took as meant. From People Make Things.`,
    },
  ];
}

const source: Source = {
  id: NML_ID,
  name: "Not Meant Literally",
  url: NML_URL,
  async scrape(ctx): Promise<ScrapeResult> {
    const html = await ctx.fetchText(NML_URL);
    const { rows, models } = parseNml(html);
    if (models < 10) throw new Error(`Not Meant Literally: ${models} models; the page changed?`);
    const main = rows.filter((r) => r.benchmarkId === NML_ID).sort((a, b) => b.value - a.value);
    return {
      benchmarks: nmlBenchmarks(),
      rows,
      raw: { "rows.json": JSON.stringify(rows) },
      notes: [`${models} models; #1 ${main[0]?.modelLabel} ${main[0]?.value}`],
    };
  },
};
export default source;
