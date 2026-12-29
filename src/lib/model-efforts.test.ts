import { describe, expect, it } from "vitest";
import type { BenchRow, ModelView } from "./model-view";
import { buildEfforts, byEffortDesc, bestValue, cardRows, effortIdx } from "./model-efforts";

const mine = (rows: [string, string, number, number?][]): ModelView["mine"] =>
  rows.map(([id, effort, score, measuredShare = 1], i) => ({ id, effort, score, rank: i + 1, measuredShare }));
const view = (
  m: ModelView["mine"],
  cost: Record<string, Partial<ModelView["cost"]["rows"][number]>> = {},
  extra: Partial<ModelView> = {},
) =>
  ({
    model: { id: "m", name: "M" },
    mine: m,
    total: 90,
    loose: false,
    costBasis: "api",
    bar: [0, 100],
    cost: {
      rows: m.map((r) => ({ id: r.id, modelId: "m", name: "M", effort: r.effort, score: r.score, ...cost[r.id] })),
      floor: 0,
      hasFree: false,
      models: 1,
    },
    ...extra,
  }) as Pick<ModelView, "mine" | "total" | "cost" | "model" | "loose" | "costBasis" | "bar">;

describe("effort order", () => {
  it("runs from default to max and puts unknown labels last", () => {
    expect(
      ["max", "mystery", "low", "default", "xhigh", "medium", "high", "none"].sort(
        (a, b) => effortIdx(a) - effortIdx(b),
      ),
    ).toEqual(["default", "none", "low", "medium", "high", "xhigh", "max", "mystery"]);
    expect(byEffortDesc([{ effort: "low" }, { effort: "max" }, { effort: "high" }]).map((r) => r.effort)).toEqual([
      "max",
      "high",
      "low",
    ]);
  });
});

describe("best value", () => {
  const r = (id: string, effort: string, score: number, cost?: number) => ({ id, effort, score, cost });
  it("is the cheapest effort within 5% of the top score", () => {
    expect(bestValue([r("a", "max", 64.7, 0.15), r("b", "high", 61.9, 0.049), r("c", "low", 53.9, 0.03)])).toBe("b");
  });
  it("is the top effort when nothing cheaper is close, and breaks cost ties toward the lower effort", () => {
    expect(bestValue([r("a", "max", 80, 1), r("b", "low", 50, 0.1)])).toBe("a");
    expect(bestValue([r("a", "max", 80, 0.5), r("b", "high", 79, 0.5)])).toBe("b");
  });
  it("counts the 5% from where the scale's bars start", () => {
    const opus = [r("a", "max", 168.9, 1), r("b", "xhigh", 166.4, 0.6), r("c", "low", 161.1, 0.1)];
    expect(bestValue(opus)).toBe("c");
    expect(bestValue(opus, 100)).toBe("b");
  });
});

describe("effort rows", () => {
  it("lists highest effort first with the step over the effort below and marks the best value", () => {
    const d = buildEfforts(
      view(
        mine([
          ["a", "max", 64.7],
          ["b", "xhigh", 62.2],
          ["c", "high", 61.9],
          ["d", "low", 53.9],
        ]),
        {
          a: { costUsd: 0.15, tpt: 600, tokens: 274000 },
          b: { costUsd: 0.077 },
          c: { costUsd: 0.049 },
          d: { costUsd: 0.03 },
        },
      ),
    );
    expect(d.list.map((r) => r.effort)).toEqual(["max", "xhigh", "high", "low"]);
    expect(d.list.map((r) => r.step)).toEqual([2.5, 0.3, 8, null]);
    expect(d.best).toBe("c");
    expect(d.list.find((r) => r.best)?.effort).toBe("high");
    expect(d).toMatchObject({ hasCost: true, hasTime: true, hasTokens: true, plan: false, total: 90 });
  });
  it("reads a negative cost as missing, keeps zero, and ignores other models' cost rows", () => {
    const v = view(
      mine([
        ["a", "high", 60],
        ["b", "low", 50],
      ]),
      { a: { costUsd: -1 }, b: { costUsd: 0 } },
    );
    v.cost.rows.push({ id: "a", modelId: "other", name: "O", effort: "high", score: 1, costUsd: 9 });
    const d = buildEfforts(v);
    expect(d.list.map((r) => r.cost)).toEqual([undefined, 0]);
  });
  it("marks estimates only in a loose ranking, and the plan basis", () => {
    const m = mine([
      ["a", "high", 60, 0.4],
      ["b", "low", 50, 1],
    ]);
    expect(buildEfforts(view(m)).list.map((r) => r.est)).toEqual([false, false]);
    const d = buildEfforts(view(m, {}, { loose: true, costBasis: "subscription" }));
    expect(d.list.map((r) => r.est)).toEqual([true, false]);
    expect(d.plan).toBe(true);
  });
  it("marks an effort the index publishes no score for", () => {
    const m = mine([
      ["a", "max", 168.9],
      ["b", "low", 161.1],
    ]);
    m[1].estimated = true;
    expect(buildEfforts(view(m, {}, { bar: [100, 173.4] })).list.map((r) => r.est)).toEqual([false, true]);
  });
});

describe("benchmark card rows", () => {
  const row = (effort: string, rank: number): BenchRow => ({
    variantId: effort,
    modelId: "m",
    effort,
    value: 100 - rank,
    rank,
  });
  it("orders efforts high to low and marks the best placed one", () => {
    const { rows, best, single } = cardRows({}, [row("low", 3), row("max", 9), row("high", 1)]);
    expect(rows.map((r) => r.effort)).toEqual(["max", "high", "low"]);
    expect(best?.effort).toBe("high");
    expect(single).toBe(false);
  });
});
