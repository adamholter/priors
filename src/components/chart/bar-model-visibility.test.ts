import { describe, expect, it } from "vitest";
import { only } from "./bar-model-visibility";

describe("a bar chart's own models", () => {
  it("shows exactly the models asked for, whatever the chart draws by default", () => {
    const models = ["a", "b", "c", "d"],
      defaults = new Set(["a", "b"]);
    for (const ids of [["a"], ["c", "d"], ["b", "c"], [], models]) {
      const { shown, hidden } = only(models, defaults, ids);
      expect(models.filter((id) => (defaults.has(id) || shown.includes(id)) && !hidden.includes(id))).toEqual(ids);
    }
  });
});
