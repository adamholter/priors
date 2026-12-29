import { describe, expect, it } from "vitest";
import { beatenOnPlan, isClosedPlan, type Standing } from "./plan-subsidies";

describe("plan names", () => {
  it("tells a closed plan", () => {
    expect([
      isClosedPlan("ChatGPT Pro, legacy"),
      isClosedPlan("Claude Max (existing subscribers)"),
      isClosedPlan("Claude Pro"),
    ]).toEqual([true, true, false]);
  });
});

describe("models a plan's figure leaves out", () => {
  const on = (rows: Record<string, Standing | undefined>) => beatenOnPlan(Object.keys(rows), (id) => rows[id]);
  it("leaves out a model another on the plan beats on score and cost, naming the best of those better on both", () => {
    const out = on({
      new: { score: 60, cost: 2 },
      mid: { score: 55, cost: 1.5 },
      old: { score: 44, cost: 4 },
      small: { score: 35, cost: 0.1 },
    });
    expect([...out]).toEqual([["old", { by: "new", why: "scores higher for less" }]]);
  });
  it("counts a tie on one side as beaten only when the other side is strictly better", () => {
    expect(
      Object.fromEntries(on({ a: { score: 50, cost: 1 }, b: { score: 50, cost: 2 }, c: { score: 40, cost: 1 } })),
    ).toEqual({ b: { by: "a", why: "scores as high for less" }, c: { by: "a", why: "scores higher for the same" } });
    expect(on({ a: { score: 50, cost: 1 }, twin: { score: 50, cost: 1 } }).size).toBe(0);
  });
  it("never judges a model without a score or cost, and never lets one beat another", () => {
    expect(on({ unscored: undefined, old: { score: 30, cost: 9 }, cheap: { score: 20, cost: 0.1 } }).size).toBe(0);
  });
  it("judges within the plan's own models: the same model can count on one plan and not another", () => {
    const rows: Record<string, Standing> = {
      neon: { score: 61, cost: 2 },
      carbon: { score: 60, cost: 3 },
      flash: { score: 30, cost: 0.5 },
    };
    expect([...beatenOnPlan(["neon", "carbon", "flash"], (id) => rows[id]).keys()]).toEqual(["carbon"]);
    expect(beatenOnPlan(["carbon", "flash"], (id) => rows[id]).size).toBe(0);
  });
});
