import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { parseVoxelBench, VOXEL_TRACKS } from "./sources/voxelbench";

const load = (f: string) => JSON.parse(readFileSync(path.join(__dirname, "fixtures", f), "utf8"));

describe("VoxelBench", () => {
  it("reads the Elo board (2026-12-23 API): rating with its ± interval, votes in the note", () => {
    const rows = parseVoxelBench(load("voxelbench-text.json"), VOXEL_TRACKS[0]);
    expect(rows).toHaveLength(49);
    expect(rows[0]).toMatchObject({
      benchmarkId: "voxelbench-text",
      modelLabel: "GPT-6.3 Astra",
      effort: undefined,
      value: 1667.94,
      ci: [1667.94 - 70.95, 1667.94 + 70.95],
    });
    expect(rows[0].note).toContain("412 votes");
    expect(rows.map((r) => r.modelLabel).filter((l) => !normalizeLabel(l).ok)).toEqual([]);
  });
  it("leaves out image-track models with no votes yet (they sit at the starting rating)", () => {
    const rows = parseVoxelBench(load("voxelbench-image.json"), VOXEL_TRACKS[1]);
    expect(rows).toHaveLength(13);
    expect(rows.find((r) => r.modelLabel === "Claude Opus 5.5")).toBeUndefined();
    expect(rows[0]).toMatchObject({ modelLabel: "Claude Opus 5.6", value: 1355.47 });
  });
  it("fails loudly on an empty answer", () => {
    expect(() => parseVoxelBench({ entries: [] }, VOXEL_TRACKS[0])).toThrow(/empty/);
  });
});
