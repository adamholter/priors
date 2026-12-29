import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { rscText } from "./sources/_rsc";
import { findBoardState } from "./sources/terminalbench";

const html = readFileSync(new URL("./fixtures/terminalbench/tbench-main-2026-12-13.html", import.meta.url), "utf8");

describe("Terminal-Bench", () => {
  it('finds the board state in its own RSC chunk (2026-12-12 on), not under a "data" key', () => {
    const state = findBoardState(rscText(html))!;
    expect(state.leaderboard.title).toBe("Terminal-Bench 4.1");
    expect(state.rows).toHaveLength(72);
    const top = state.rows.find((r) => r.metadata.model_display?.label === "GPT-6.3 Astra")!;
    expect(top.metrics.accuracy).toBe(68.18);
    expect(top.metadata).toMatchObject({ reasoning_effort: "max", agent_display: { label: "Codex" } });
    expect(normalizeLabel("GPT-6.3 Astra").ok && normalizeLabel("GPT-6.3 Astra")).toMatchObject({
      modelId: "gpt-6.3-astra",
    });
  });
  it("still reads the older dehydrated form", () => {
    const old = `{"queries":[{"state":{"data":{"leaderboard":{"name":"4-0-0","title":"Terminal-Bench 4.0"},"rows":[{"metadata":{},"metrics":{"accuracy":50}}]}}}]}`;
    expect(findBoardState(old)?.leaderboard.title).toBe("Terminal-Bench 4.0");
  });
  it("finds nothing on a page without a board", () => expect(findBoardState("<html></html>")).toBeUndefined());
});
