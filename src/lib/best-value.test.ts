import { describe, expect, it } from "vitest";
import { bestValue } from "./best-value";

const plan = (name: string, feeUsd: number, multiple?: number) => ({
  plan: name,
  feeUsd,
  ...(multiple ? { ratio: 1 / multiple } : {}),
});
describe("bestValue", () => {
  it("is the plan on sale with the most API value per dollar, and the cheapest one beside it", () => {
    const r = bestValue({
      plans: [plan("Pro", 20, 60), plan("Max", 100, 77), plan("Old, legacy", 30, 200)],
      providers: [],
    });
    expect([r.best?.plan, r.cheapest?.plan]).toEqual(["Max", "Pro"]);
  });
  it("takes the lower fee when plans tie, and names one plan once", () => {
    const r = bestValue({ plans: [plan("Pro 20x", 200, 15), plan("Pro 10x", 100, 15)], providers: [] });
    expect([r.best?.plan, r.cheapest]).toEqual(["Pro 10x", undefined]);
  });
  it("calls no plan best while none is measured, but still names the cheapest", () => {
    const r = bestValue({
      plans: [plan("Team", 40), plan("Solo", 10)],
      providers: [{ provider: "A" }, { provider: "B", input: 1, output: 2 }] as never,
    });
    expect([r.best, r.cheapest?.plan, r.api?.provider]).toEqual([undefined, "Solo", "B"]);
  });
});
