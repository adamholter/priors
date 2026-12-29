import { expect, it } from "vitest";
import { marginLabel, spotlightLines, spotlights } from "./spotlight-marks";

it("previews all efforts and speed tiers without joining different tiers", () => {
  expect(spotlights("m", "m+fast")).toBe(true);
  expect(spotlights("m+fast", "m")).toBe(false);
  expect(spotlights("m", "m2")).toBe(false);
  const dot = (id: string, x: number) => ({ x, p: { x, r: { model: { id } } } });
  const a = dot("m", 8),
    b = dot("m+fast", 3),
    c = dot("m", 2);
  expect(spotlightLines([a, b, c])).toEqual([[c, a]]);
});

it("covers a label and its halo when the text extends past the grid", () => {
  expect(marginLabel(12, 60, 40, 12, 30, 25, 300)).toEqual({ x: 9, y: 57, width: 46, height: 18 });
  expect(marginLabel(40, 290, 60, 10, 30, 25, 300)).toBeDefined();
  expect(marginLabel(40, 70, 60, 10, 30, 25, 300)).toBeUndefined();
});
