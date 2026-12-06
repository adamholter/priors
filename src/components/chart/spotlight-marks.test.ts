import { expect, it } from "vitest";
import { spotlightLines, spotlights } from "./spotlight-marks";

it("previews all efforts and speed tiers without joining different tiers", () => {
  expect(spotlights("m", "m+fast")).toBe(true);
  expect(spotlights("m+fast", "m")).toBe(false);
  expect(spotlights("m", "m2")).toBe(false);
  const dot = (id: string, x: number) => ({ x, p: { x, r: { model: { id } } } });
  const a = dot("m", 8), b = dot("m+fast", 3), c = dot("m", 2);
  expect(spotlightLines([a, b, c])).toEqual([[c, a]]);
});
