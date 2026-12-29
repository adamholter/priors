import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { NOAH_BOARDS, parseNoahBench, seconds } from "./sources/noahbench";

const html = readFileSync(new URL("./fixtures/noahbench/board-2026-12-02.html", import.meta.url), "utf8");

describe("NoahBench", () => {
  const { rows, tasks, skipped, unknown } = parseNoahBench(html);
  const of = (id: string) => rows.filter((r) => r.benchmarkId === id);
  it("reads the three boards with effort, harness, cost and time per task", () => {
    expect([of(NOAH_BOARDS.v2).length, of(NOAH_BOARDS.v1).length, of(NOAH_BOARDS.comprehension).length]).toEqual([
      12, 20, 13,
    ]);
    expect(tasks).toEqual({ v1: 20, v2: 28, comprehension: 19 });
    expect(unknown).toEqual([]);
    expect(of(NOAH_BOARDS.v2)[0]).toMatchObject({
      modelLabel: "Gemini 4 Neon",
      effort: "xhigh",
      durationSec: 1860,
      costUsd: undefined,
      note: "passed 19 of 28 tasks",
    });
    expect(of(NOAH_BOARDS.v2)[1]).toMatchObject({ modelLabel: "Gemini 4 Carbon", effort: "high" });
    expect(of(NOAH_BOARDS.v1)[0]).toMatchObject({
      modelLabel: "GPT-6.1 Sol",
      effort: "xhigh",
      value: 61,
      costUsd: 0.85,
      durationSec: 960,
      harness: "Codex",
    });
    expect(of(NOAH_BOARDS.v1).find((r) => r.modelLabel === "Muse Wonder")).toMatchObject({
      effortUnstated: true,
      harness: "ck",
    });
  });
  it("leaves out models that have not run a whole board", () => {
    expect(skipped).toHaveLength(12);
    expect(of(NOAH_BOARDS.v2).some((r) => r.modelLabel === "Claude Fable 5.1")).toBe(false);
  });
  it("knows every model", () => {
    expect([
      ...new Set(rows.filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok).map((r) => r.modelLabel)),
    ]).toEqual([]);
  });
  it("reads times", () =>
    expect(["1h 18m", "16m", "41s", "5h 0m", "—"].map(seconds)).toEqual([4680, 960, 41, 18000, undefined]));
  it("throws on a changed page", () => {
    expect(() => parseNoahBench("<html></html>")).toThrow(/no v2 board/);
    expect(() => parseNoahBench(html.replace("width:61.0%", "width:16.0%"))).toThrow(/disagree/);
  });
});
