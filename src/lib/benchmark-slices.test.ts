import { describe, expect, it } from "vitest";
import type { Lab } from "@/data/types";
import type { RankedVariant } from "@/engine";
import type { BenchMetric } from "./benchmark-metrics";
import { measureStat } from "./benchmark-slices";

const metric = (
  key: string,
  group: string,
  values: Record<string, number>,
  better: "lower" | "higher" = "higher",
): BenchMetric => ({
  id: `d:${group ? `${group}.` : ""}${key}`,
  label: key,
  group,
  key,
  kind: "percent",
  better,
  values: new Map(Object.entries(values)),
});
const row = (variant: string, model: string, score: number) =>
  ({ variant: { id: variant }, model: { id: model, labId: "lab", name: model }, score }) as unknown as RankedVariant;
const labs = [{ id: "lab", color: "#123456" }] as Lab[];

describe("measureStat", () => {
  const ranked = [row("a@h", "a", 90), row("b@h", "b", 70), row("c@h", "c", 50), row("c@l", "c", 40)];
  it("finds the leader by the measure's direction and scales marks along its range", () => {
    const high = measureStat(metric("x", "", { "a@h": 10, "b@h": 20, "c@h": 30, "c@l": 15 }), ranked, labs);
    expect(high.leader).toMatchObject({ name: "c", text: "30.0%" });
    expect(high).toMatchObject({ n: 4, min: 10, max: 30 });
    expect(high.top.map((m) => m.t)).toEqual([1, 0.5, 0]);
    const low = measureStat(metric("x", "", { "a@h": 10, "b@h": 20, "c@h": 30, "c@l": 15 }, "lower"), ranked, labs);
    expect(low.leader?.name).toBe("a");
  });

  it("counts a model once however many efforts it ran, and ignores rows without a value", () => {
    const s = measureStat(metric("x", "", { "a@h": 10, "c@h": 30, "c@l": 25 }), ranked, labs);
    expect(s).toMatchObject({ n: 3, models: 2 });
    expect(s.top).toHaveLength(2);
    expect(s.hot).toHaveLength(2);
    expect(s.pts.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
  });
});
