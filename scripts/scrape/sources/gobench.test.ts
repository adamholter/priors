import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../../src/data/normalize";
import { GOBENCH_ID, parseGoBench } from "./gobench";

const data = JSON.parse(
  readFileSync(new URL("../fixtures/gobench/benchmark-2026-12-05.json", import.meta.url), "utf8"),
);

describe("GoBench summary file", () => {
  it("reads Track 1 Elo per model and setting, best first, engines left out", () => {
    const r = parseGoBench(data);
    expect(r.benchmarks[0]).toMatchObject({
      id: GOBENCH_ID,
      unit: "elo",
      higherIsBetter: true,
      category: "games",
      lastUpdated: "2026-12-05",
    });
    expect(r.rows).toHaveLength(36);
    expect(r.rows[0]).toMatchObject({
      modelLabel: "GPT-6 Astra",
      effort: "max",
      value: 2564.4,
      ci: [2424.4, 2704.3],
      details: { games: 30, wins: 17, draws: 3, losses: 10 },
    });
    expect(r.rows.find((x) => x.modelLabel === "GPT-6.2 Astra" && x.effort === "xhigh")?.value).toBe(2363.4);
    expect(r.rows[1]).toMatchObject({ modelLabel: "Claude Fable 5.2", value: 2563.8 });
    expect(r.rows.some((x) => /katago/i.test(x.modelLabel))).toBe(false);
  });
  it("every label resolves to a known model", () => {
    const ids = parseGoBench(data).rows.map((x) => {
      const n = normalizeLabel(x.modelLabel, x.effort);
      return n.ok ? n.modelId : `unknown:${x.modelLabel}`;
    });
    expect(ids.filter((i) => i.startsWith("unknown"))).toEqual([]);
    expect(ids).toContain("claude-fable-5.2");
  });
  it("fails visibly on a missing track, reshaped row or unknown setting", () => {
    expect(() => parseGoBench({ tracks: [] })).toThrow(/Track 1/);
    expect(() => parseGoBench({ tracks: [{ id: 1, results: [{ model: "X" }] }] })).toThrow(/changed shape/);
    expect(() =>
      parseGoBench({ tracks: [{ id: 1, results: [{ model: "X", elo: 1, reasoning_setting: "Turbo" }] }] }),
    ).toThrow(/unknown reasoning setting/);
  });
});
