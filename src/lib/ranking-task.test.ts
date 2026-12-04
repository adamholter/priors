import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import type { RankedVariant } from "@/engine";
import { linkedViews, viewParam } from "./highlight-link";
import { rankingTask, taskCost, taskSourceName, taskTime } from "./ranking-task";
import { decodeIndex, encodeIndex } from "./url";

describe("the leaderboard's cost and time per task", () => {
  it("writes short figures, and a dash where nothing was measured", () => {
    expect([undefined, 0, 0.004, 0.5, 12.34, 240.4].map(taskCost)).toEqual(["–", "free", "$0.004", "$0.50", "$12.3", "$240"]);
    expect([undefined, 0.2, 45, 59.7, 252, 600, 3599, 5400].map(taskTime)).toEqual(["–", "1s", "45s", "1.0m", "4.2m", "10m", "1.0h", "1.5h"]);
  });

  it("reads each row's time at its own effort, never another's", () => {
    const snapshot = { models: [{ id: "m" }], variants: [{ id: "m@high", modelId: "m" }, { id: "m@low", modelId: "m" }], benchmarks: [{ id: "bench" }], observations: [{ benchmarkId: "bench", variantId: "m@high", value: 1, durationSec: 90, observedAt: "" }], labs: [] } as unknown as Snapshot;
    const task = rankingTask(snapshot, { time: "bench", timeName: "Bench", costName: "Bench", subscription: false, showEffort: false });
    const row = (id: string, costUsd?: number) => ({ variant: { id }, costUsd }) as unknown as RankedVariant;
    expect(task.of(row("m@high", 1.5))).toEqual(["$1.50", "1.5m"]);
    expect(task.of(row("m@low"))).toEqual(["–", "–"]);
    expect(task.note).toBe("Per task at best-scoring effort · Bench");
    expect(taskSourceName("t3-code")).toBe("T3 Code");
  });

  it("travels with an index in links, and a link can switch it off again", () => {
    const saved = decodeIndex("x|a:1", "a")!, on = { ...saved, taskColumns: true };
    expect(decodeIndex(encodeIndex(on), "a")!.taskColumns).toBe(true);
    expect(encodeIndex(saved)).not.toContain("task=");
    expect(viewParam(on, saved)).toBe("task=1");
    expect(viewParam(saved, on)).toBe("task=0");
    expect(linkedViews([on], new URLSearchParams({ hv: "task=0" }))[0].taskColumns).toBeFalsy();
  });
});
