import { describe, expect, it } from "vitest";
import { fromSlider, SLIDER_MAX, toSlider } from "./mix-slider";

describe("mix sliders", () => {
  it("a position and its weight round-trip, and the right end is four units", () => {
    for (const p of [1, 17, 50, 83, 100]) expect(Math.round(toSlider(fromSlider(p, 18.6), 18.6))).toBe(p);
    expect(fromSlider(SLIDER_MAX, 10)).toBe(40);
    expect(fromSlider(0, 10)).toBe(0);
  });
});
