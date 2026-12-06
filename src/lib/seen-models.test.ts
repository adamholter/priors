import { describe, expect, it } from "vitest";
import { newModels } from "./seen-models";

describe("newModels", () => {
  it("labels nothing on a first visit, and remembers every model", () => {
    const { fresh, save } = newModels(["a", "b"], null);
    expect([...fresh]).toEqual([]);
    expect(JSON.parse(save)).toEqual(["a", "b"]);
  });

  it("labels only models added since the last visit", () => {
    const { fresh, save } = newModels(["a", "b", "c"], JSON.stringify(["a", "b"]));
    expect([...fresh]).toEqual(["c"]);
    expect(JSON.parse(save)).toEqual(["a", "b", "c"]);
  });

  it("treats a damaged value as a first visit", () => {
    expect([...newModels(["a"], "{not json").fresh]).toEqual([]);
    expect([...newModels(["a"], "{}").fresh]).toEqual([]);
  });
});
