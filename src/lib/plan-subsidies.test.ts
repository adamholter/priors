import { describe, expect, it } from "vitest";
import { isClosedPlan } from "./plan-subsidies";

describe("plan names", () => {
  it("tells a closed plan", () => {
    expect([isClosedPlan("ChatGPT Pro, legacy"), isClosedPlan("Claude Max (existing subscribers)"), isClosedPlan("Claude Pro")]).toEqual([true, true, false]);
  });
});
