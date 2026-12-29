import { describe, expect, it } from "vitest";
import { countUsage, foldModelId, MIN_USAGE_TURNS, type UsageRow } from "./t3-usage";

describe("T3 Code usage", () => {
  it("folds the route a harness took into the model", () => {
    expect(
      [
        "claude-opus-5-5[1m]",
        "github-copilot/claude-opus-5.5",
        "claude-cli/claude-opus-5-5",
        "us.openai.gpt-6.1-terra",
        "openai.gpt-5.6-sol",
        "gpt-5.6-luna-us-sovereign",
        "openai/gpt-6.2-astra-ultrafast",
        "gemini-4-neon-high",
        "antigravity/gemini-4-neon",
        "vertex:gemini-4-neon",
        "google/antigravity-gemini-3.8-flash",
        "swe-2-flash-medium",
        "Gemini 4 Neon",
      ].map(foldModelId),
    ).toEqual([
      "claude-opus-5-5",
      "claude-opus-5.5",
      "claude-opus-5-5",
      "gpt-6.1-terra",
      "gpt-5.6-sol",
      "gpt-5.6-luna",
      "gpt-6.2-astra",
      "gemini-4-neon",
      "gemini-4-neon",
      "gemini-4-neon",
      "gemini-3.8-flash",
      "swe-2-flash",
      "Gemini 4 Neon",
    ]);
  });

  const row = (day: string, harness: string, model: string, turns: number): UsageRow => ({
    day,
    harness,
    model,
    turns,
  });
  const days = ["2026-12-05", "2026-12-06"];
  const rows = [
    row("2026-12-05", "claudeAgent", "Opus 5.5", 6000),
    row("2026-12-05", "opencode", "Opus 5.5", 1000),
    row("2026-12-05", "antigravity", "Gemini 4 Neon", 2000),
    row("2026-12-05", "antigravity", "Unreported model", 1000),
    row("2026-12-06", "claudeAgent", "Opus 5.5", 3000),
    row("2026-12-06", "other", "GLM 5.3 Flash", 999),
    row("2026-12-06", "codex", "Other models", 1),
    row("2026-12-07", "codex", "GPT-6.1 Sol", 5000),
  ];
  it("counts every turn in the window toward its day, and lists each model Priors knows from every harness", () => {
    const u = countUsage(rows, days);
    expect([u.total, u.dayTotals, u.unplaced]).toEqual([14000, [10000, 4000], 1001]);
    expect(u.models.get("claude-opus-5.5")).toEqual({
      label: "Opus 5.5",
      turns: 10000,
      daily: [7000, 3000],
      harnesses: ["claudeAgent", "opencode"],
    });
  });
  it("lists Antigravity's Gemini turns, which name their model only once completed", () => {
    expect(countUsage(rows, days).models.get("gemini-4-neon")).toMatchObject({
      turns: 2000,
      harnesses: ["antigravity"],
    });
  });
  it("lists no model resting on too few turns", () => {
    const u = countUsage(rows, days);
    expect([...u.models.keys()].sort()).toEqual(["claude-opus-5.5", "gemini-4-neon"]);
    expect([u.small, MIN_USAGE_TURNS]).toEqual([999, 1000]);
  });
});
