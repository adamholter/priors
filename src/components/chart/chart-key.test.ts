import { describe, expect, it } from "vitest";
import type { Lab } from "@/data/types";
import type { RankedVariant } from "@/engine";
import { MIN_MODELS } from "@/lib/chart-focus";
import { groupModels, keyData, type KeyDataInput } from "./chart-key";
import { EMPTY_HIDDEN } from "./chart-visibility";
import { LIGHT_PALETTE } from "./palette";
import type { ScatterPoint } from "./scatter-option";

const point = (model: string, effort: string, score: number, x: number, labId = "lab-a"): ScatterPoint => ({
  x,
  r: {
    model: { id: model, name: model.toUpperCase(), labId },
    variant: { id: `${model}@${effort}`, effort },
    score,
  } as unknown as RankedVariant,
});
const lab = (id: string, name: string, color: string) => ({ id, name, color }) as Lab;
const labs = [
  lab("lab-a", "Alpha", "#112233"),
  lab("lab-b", "Beta", "#445566"),
  lab("grey-1", "Grey One", "#A3A39B"),
  lab("grey-2", "Grey Two", "#a3a39b"),
];

// a, b, c and d sit on the frontier (lower x is better); aLow and old do not, and old is a model of its own.
const a = point("a", "high", 80, 5),
  aLow = point("a", "low", 60, 6),
  b = point("b", "high", 70, 3, "lab-b"),
  c = point("c", "default", 40, 2, "grey-1"),
  d = point("d", "default", 30, 1, "grey-2"),
  old = point("old", "default", 20, 9);
const base = (over: Partial<KeyDataInput> = {}): KeyDataInput => ({
  pts: [a, aLow, b, c, d],
  allPoints: [a, aLow, b, c, d],
  chartPoints: [a, aLow, b, c, d, old],
  canTrim: true,
  trimmed: true,
  allModels: false,
  hidden: EMPTY_HIDDEN,
  frontier: [d, c, b, a],
  showFrontier: true,
  labs,
  pal: LIGHT_PALETTE,
  better: "lower",
  keep: [],
  ...over,
});

describe("chart key grouping", () => {
  it("groups efforts under their model, best score first, and marks frontier models", () => {
    const rows = groupModels([aLow, b, a], new Set(["a@high"]));
    expect(rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(rows[0]).toMatchObject({ name: "A", labId: "lab-a", frontier: true });
    expect(rows[0].best).toBe(a);
    expect(rows[0].points).toEqual([aLow, a]);
    expect(rows[1].frontier).toBe(false);
  });
});

describe("chart key data", () => {
  it("lists the labs on the chart best first, with the neutral greys as one Other row last", () => {
    const { labRows } = keyData(base());
    expect(labRows.map((r) => r.name)).toEqual(["Alpha", "Beta", "Other"]);
    expect(labRows[2].labIds).toEqual(["grey-1", "grey-2"]);
    expect(labRows[2].neutral).toBe(true);
  });
  it("names the models the default trim leaves out", () => {
    const k = keyData(base());
    expect(k.trimmedModels.map((m) => m.id)).toEqual(["old"]);
    expect(k.defaultOut).toBe(1);
    expect(k.removed).toEqual([]);
  });
  it("leaves nothing out when the trim is off, but still counts what it would hold back", () => {
    const more = Array.from({ length: MIN_MODELS - 4 }, (_, i) => point(`n${i}`, "high", 29 - i / 10, 9)),
      every = [a, aLow, b, c, d, ...more, old];
    const k = keyData(base({ trimmed: false, allModels: true, chartPoints: every, allPoints: every, pts: every }));
    expect(k.trimmedModels).toEqual([]);
    expect(k.defaultOut).toBe(1);
    expect(keyData(base({ trimmed: false, allModels: false, canTrim: false })).defaultOut).toBe(0);
  });
  it("does not count a dominated effort of a frontier model as a hidden model", () => {
    const chartPoints = [a, aLow, b, c, d];
    const all = keyData(
      base({ chartPoints, allPoints: chartPoints, pts: chartPoints, trimmed: false, allModels: true }),
    );
    expect(all.defaultOut).toBe(0);
    expect(all.on.find((m) => m.id === "a")?.points).toEqual([a, aLow]);
  });
  it("lists a removed model whole and one removed effort of a model that stays", () => {
    const k = keyData(
      base({ pts: [a, c, d], allPoints: [a, aLow, b, c, d], hidden: { models: ["b"], efforts: ["a@low", "b@high"] } }),
    );
    expect(k.removed.map((r) => r.key)).toEqual(["m:b", "e:a@low"]);
    expect(k.removed[0]).toMatchObject({ label: "B", modelId: "b", labId: "lab-b" });
    expect(k.removed[1]).toMatchObject({ label: "A low", modelId: "a", labId: "lab-a" });
    expect(k.removed[1].model?.id).toBe("a");
  });
});
