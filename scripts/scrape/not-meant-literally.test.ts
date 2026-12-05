import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { NML_BOTH_ID, NML_ID, NML_SERIOUS_ID, nmlBenchmarks, parseNml } from "./sources/not-meant-literally";

const html = readFileSync(new URL("./fixtures/not-meant-literally/page-2026-12-05.html", import.meta.url), "utf8");

describe("Not Meant Literally", () => {
  const { rows, models } = parseNml(html);
  const of = (id: string, model: string) => rows.find((r) => r.benchmarkId === id && r.modelLabel === model);
  const leader = (id: string) => rows.filter((r) => r.benchmarkId === id).sort((a, b) => b.value - a.value)[0].modelLabel;

  it("reads all twelve models on all three scores, with the publisher's ranges", () => {
    expect(models).toBe(12);
    for (const id of [NML_ID, NML_BOTH_ID, NML_SERIOUS_ID]) expect(rows.filter((r) => r.benchmarkId === id)).toHaveLength(12);
    expect(of(NML_ID, "Grok 4.7")).toMatchObject({ value: 62.2, ci: [53.9, 70.4], details: { bothEqualWeight: 76.8, seriousLinesKept: 91.5 } });
    expect(of(NML_BOTH_ID, "Claude Opus 5.5")).toMatchObject({ value: 78.5, ci: [74.2, 82.9] });
    expect(of(NML_SERIOUS_ID, "Kimi K3.1 Pro")).toMatchObject({ value: 98.5 });
    expect(of(NML_ID, "Kimi K3.1 Pro")!.value).toBe(43.6);
  });
  it("keeps the scores apart: jokes caught and both-weighted have different leaders", () => {
    expect([leader(NML_ID), leader(NML_BOTH_ID)]).toEqual(["Grok 4.7", "Claude Opus 5.5"]);
  });
  it("files every model under the name Priors already has", () => {
    const ids = rows.filter((r) => r.benchmarkId === NML_ID).map((r) => { const n = normalizeLabel(r.modelLabel, r.effort); return n.ok ? n.modelId : `unknown ${r.modelLabel}`; });
    expect(ids.sort()).toEqual(["aa-muse-wonder", "claude-haiku-5.5", "claude-opus-5.5", "deepseek-v4.1-flash", "gemini-4-hydrogen", "gemini-4-neon", "glm-5.3", "gpt-6-luna", "gpt-6.2-astra", "grok-4.7", "kimi-k3.1", "mimo-v2.6-pro"]);
  });
  it("fails rather than publish a table the page's chart disagrees with, or a page without it", () => {
    expect(() => parseNml(html.replace(/opus:\{bal:78\.5,lo:74\.2,hi:82\.9,nl:60,/, "opus:{bal:78.5,lo:74.2,hi:82.9,nl:61,"))).toThrow(/disagree on Claude Opus 5\.5/);
    expect(() => parseNml(html.replace("const D = {", "const Q = {"))).toThrow(/results table is gone/);
  });
  it("is one board with two views, out of default mixes", () => {
    expect(nmlBenchmarks().map((b) => [b.id, b.variantOf, b.defaultWeight, b.eligibleForDefault])).toEqual([[NML_ID, undefined, 0, false], [NML_BOTH_ID, NML_ID, 0, false], [NML_SERIOUS_ID, NML_ID, 0, false]]);
  });
});
