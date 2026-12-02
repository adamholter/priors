import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import { presetMix, presetOf, qualityPresets, testKey } from "./quality-presets";

describe("testKey", () => {
  it("is one key for a test's versions and publishers, and different keys for different tests", () => {
    expect(testKey("FrontierCode 2.0-AA")).toBe(testKey("FrontierCode 2.0"));
    expect(testKey("Terminal-Bench v4.1-AA")).toBe(testKey("Terminal-Bench 4"));
    expect(testKey("CritPt v2")).toBe(testKey("CritPt"));
    expect(testKey("Terminal-Bench-Science-AA")).not.toBe(testKey("Terminal-Bench v4.1-AA"));
    expect(testKey("SimpleBench")).not.toBe(testKey("MazeBench"));
  });
});

describe("presetOf", () => {
  const presets: { id: string; weights: Record<string, number> }[] = [{ id: "a", weights: { x: 90, y: 60 } }, { id: "b", weights: { x: 90 } }];
  it("knows a preset only while every weight is as it came", () => {
    expect(presetOf(presets, { x: 90, y: 60, z: 0 })?.id).toBe("a");
    expect(presetOf(presets, { x: 90 })?.id).toBe("b");
    expect(presetOf(presets, { x: 90, y: 61 })).toBeUndefined();
    expect(presetOf(presets, {})).toBeUndefined();
  });
});

describe("presetMix", () => {
  it("requires no benchmark and estimates gaps, so a model missing one test is still ranked", () => {
    const mix = presetMix({ name: "Coding", weights: { x: 1 } }, "i");
    expect(mix).toMatchObject({ id: "i", name: "Coding", weights: { x: 1 }, required: [], estimateMissing: true, strictness: 50 });
  });
});

describe("qualityPresets", () => {
  it("is nothing for data with no benchmark good enough", () => {
    expect(qualityPresets({ date: "2026-12-02", benchmarks: [], models: [], variants: [], observations: [], labs: [], sources: [] } as unknown as Snapshot)).toEqual([]);
  });
});
