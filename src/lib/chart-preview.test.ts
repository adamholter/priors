import { expect, test } from "vitest";
import { loadSnapshot } from "@/data/load";
import { computeIndex, DATA_PAGE_VIEW } from "@/engine";
import { defaultScoreMix } from "@/onboarding/defaults";
import { costChartPreview, mergeSchemes } from "./chart-preview";

// Without a drawing the page quietly shows its loading sketch, so nobody would see this break.
test("the default cost chart draws once for both schemes", async () => {
  const s = (await loadSnapshot())!, mix = defaultScoreMix(s), p = costChartPreview(s, computeIndex(s, { ...mix, variants: "all" }, DATA_PAGE_VIEW), mix)!;
  expect(p.points.split(",").length).toBeGreaterThan(5);
  expect(p.svg.match(/<svg/g)).toHaveLength(4);
  expect(p.svg).not.toMatch(/#1A1A1A|#8A8A80|#FBFBF9|zr\d|<style|NaN/);
  for (const name of new Set(p.svg.match(/--cp\d+/g))) expect(p.css.split(`${name}:`)).toHaveLength(3);
}, 60_000);

test("drawings that differ in more than paint are not merged", () => {
  expect(mergeSchemes('<path stroke="#fff"/>', '<path stroke="#000"/>', new Map())).toBe('<path stroke="var(--cp0)"/>');
  expect(mergeSchemes('<path d="M1" stroke="#fff"/>', '<path d="M2" stroke="#000"/>', new Map())).toBeUndefined();
});
