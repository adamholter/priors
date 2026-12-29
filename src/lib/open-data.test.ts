import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { parseSnapshot } from "@/data/load";
import { openData, type OpenData } from "./open-data";

const CLOSED =
  /artificialanalysis\.ai|vals\.ai|arcprize\.org|openrouter\.ai|semianalysis\.com|(^|\/)arena\.ai|scale\.com|surgehq\.ai|matharena\.ai|kaggle\.com|designarena|cursor\.com|mypriors\.com/;

describe("the feed the paid Actors read", () => {
  let d: OpenData;
  beforeAll(() => {
    d = openData(parseSnapshot(readFileSync("data/snapshots/latest.json.gz")), null);
  });

  it("carries no board or score from a publisher whose terms forbid reuse", () => {
    expect(d.benchmarks.filter((b) => CLOSED.test(b.url))).toEqual([]);
    expect(d.scores.filter((s) => s.src && CLOSED.test(s.src))).toEqual([]);
    expect(JSON.stringify(d.benchmarks.map((b) => b.description))).not.toMatch(/Priors/);
  });
  it("still carries a broad set, every score joined to a board and a model, and names every publisher", () => {
    expect(d.benchmarks.length).toBeGreaterThan(200);
    expect(d.scores.length).toBeGreaterThan(8000);
    expect(d.scores.every((s) => d.benchmarks[s.b] && d.models[s.m] && Number.isFinite(s.v))).toBe(true);
    expect(d.benchmarks.every((b) => b.publisher && b.url.startsWith("http"))).toBe(true);
  });
  it("gives each board one id, and models one id that is not another site's", () => {
    expect(new Set(d.benchmarks.map((b) => b.id)).size).toBe(d.benchmarks.length);
    expect(new Set(d.models.map((m) => m.id)).size).toBe(d.models.length);
    expect(d.models.filter((m) => /^(aa|vals-model)-/.test(m.id))).toEqual([]);
  });
});
