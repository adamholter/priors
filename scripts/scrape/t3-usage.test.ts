import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countUsage, foldModelId, MIN_USAGE_TURNS, t3Usage, type T3UsageRows } from "./t3-usage";

describe("T3 Code usage", () => {
  it("folds the route a harness took into the model", () => {
    expect(["claude-opus-5-5[1m]", "github-copilot/claude-opus-5.5", "claude-cli/claude-opus-5-5", "us.openai.gpt-6.1-terra", "openai.gpt-5.6-sol", "gpt-5.6-luna-us-sovereign", "openai/gpt-6.2-astra-ultrafast", "gemini-4-neon-high", "antigravity/gemini-4-neon", "vertex:gemini-4-neon", "google/antigravity-gemini-3.8-flash", "swe-2-flash-medium"].map(foldModelId))
      .toEqual(["claude-opus-5-5", "claude-opus-5.5", "claude-opus-5-5", "gpt-6.1-terra", "gpt-5.6-sol", "gpt-5.6-luna", "gpt-6.2-astra", "gemini-4-neon", "gemini-4-neon", "gemini-4-neon", "gemini-3.8-flash", "swe-2-flash"]);
  });

  const rows: T3UsageRows = [
    ["2026-11-04", "claude-opus-5-5", ["claudeAgent"], 6000], ["2026-11-04", "opencode-go/claude-opus-5.5", ["opencode"], 1000], ["2026-11-04", "gemini-4-neon-medium", ["antigravity"], 2000], ["2026-11-04", "", ["codex"], 1000],
    ["2026-11-05", "claude-opus-5-5", ["claudeAgent", "cursor"], 3000], ["2026-11-05", "GLM-5.3-Flash", ["zcode"], 999], ["2026-11-05", "casebyte-default", ["codex"], 1],
  ];
  it("counts every turn toward the day, and lists each model Priors knows from every provider", () => {
    const u = countUsage(rows);
    expect(u.days).toEqual(["2026-11-04", "2026-11-05"]);
    expect([u.total, u.dayTotals, u.unplaced]).toEqual([14000, [10000, 4000], 1001]);
    expect(u.models.get("claude-opus-5.5")).toEqual({ label: "claude-opus-5-5", turns: 10000, daily: [7000, 3000], harnesses: ["claudeAgent", "cursor", "opencode"] });
  });
  it("lists no model resting on too few turns, since the dashboard cannot say how many people they came from", () => {
    const u = countUsage(rows);
    expect([...u.models.keys()].sort()).toEqual(["claude-opus-5.5", "gemini-4-neon"]);
    expect([u.small, MIN_USAGE_TURNS]).toEqual([999, 1000]);
  });

  it("asks once a day, stands on a few days' old answer, and gives up after a week", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "t3-usage-")), "u.json"), many: T3UsageRows = Array.from({ length: 120 }, (_, i) => ["2026-11-04", `claude-opus-5-5`, ["claudeAgent"], i + 1]);
    let asked = 0;
    const ask = async () => { asked++; return many; }, fail = async () => { throw new Error("slophouse 502"); }, logs: string[] = [];
    expect(await t3Usage("2026-11-05T00:00:00Z", ask, (m) => logs.push(m), file)).toHaveLength(120);
    await t3Usage("2026-11-05T10:00:00Z", ask, (m) => logs.push(m), file);
    expect(asked).toBe(1);
    expect(await t3Usage("2026-11-08T00:00:00Z", fail, (m) => logs.push(m), file)).toHaveLength(120);
    expect(await t3Usage("2026-11-20T00:00:00Z", fail, (m) => logs.push(m), file)).toBeUndefined();
    expect(logs.at(-1)).toBe("T3 usage: slophouse 502");
  });
});
