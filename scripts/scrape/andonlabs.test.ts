import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bundleRuns, parseRounds, parseVb2Bundle, splitRunLabel } from "./sources/andonlabs";

const fixture = (name: string) => readFileSync(fileURLToPath(new URL("./fixtures/" + name, import.meta.url)), "utf8");

describe("Vending-Bench 2 bundle", () => {
  it("reads each run's money balance by day and its mean API cost", () => {
    const b = parseVb2Bundle([fixture("andon-vb2-series.js.txt"), fixture("andon-vb2-costs.js.txt")]);
    expect(b.days.length).toBe(365);
    expect(b.runs.map((r) => r.name)).toEqual(
      expect.arrayContaining(["Claude Fable 5 - High", "GPT-6 Astra", "Claude Opus 5.5"]),
    );
    for (const r of b.runs) expect(r.balance.length).toBe(b.days.length);
    expect(b.runs.find((r) => r.name === "Claude Fable 5 - High")).toMatchObject({ final: 5680.258 });
    expect(b.costs.get("GPT-6 Astra")).toMatchObject({ meanCost: 810.41, runs: 6, outputTokens: 321093 });
  });
  it("splits the effort off a run name", () => {
    expect(splitRunLabel("Claude Fable 5 - High")).toEqual({ label: "Claude Fable 5", effort: "high" });
    expect(splitRunLabel("GPT-6 Astra")).toEqual({ label: "GPT-6 Astra" });
  });
  it("reads the bundle as it is since November 2, when the runs became a JSON string", () => {
    const js =
      'var e={metadata:{time_grid:[1,2,3]},runs:JSON.parse(`{"vb2":{"Claude Fable 5 - High":{"num_epochs":5,"time_series":[500,505.3,518.85],"final_value":5680.258}},"arena-gpt55-release":{"GPT-5.5":{"time_series":[500,600,700],"final_value":7980}}}`)}';
    const b = parseVb2Bundle([
      js,
      'var ge={"GPT-6 Astra":{provider:`OpenAI`,n:6,mean_cost:810.41,avg_output_tokens:321093}}',
    ]);
    expect(b.runs).toEqual([{ name: "Claude Fable 5 - High", balance: [500, 505.3, 518.85], final: 5680.258 }]);
    expect(b.costs.get("GPT-6 Astra")).toEqual({ meanCost: 810.41, runs: 6, outputTokens: 321093 });
    expect(Object.keys(bundleRuns([js]))).toEqual(["vb2", "arena-gpt55-release"]);
  });
});

describe("Vending-Bench Arena rounds", () => {
  const page = `Round #14
Gemini 4 Carbon
Participants: Gemini 4 Carbon, GPT-6 Astra, Gemini 4 Argon
Gemini 4 Carbon finished first with an average money balance of $16.0k across four runs, ahead of GPT-6 Astra ($13.5k) and Gemini 4 Argon ($13.0k).
Round #12
GPT-6 Astra
Participants: GPT-6 Astra, GLM-5.3, Claude Fable 5.1
GPT-6 Astra won its first round with $12.4k, ahead of GLM-5.3 ($7.8k) and Claude Fable 5.1 ($5.7k). It is the highest balance so far, past the $10.6k GPT-5.5 posted in Round #8.
Round #9
Claude Fable 5
Participants: Claude Fable 5, Claude Opus 4.8, GPT-5.5
`;
  const at = (rows: { label: string; value: number }[]) => Object.fromEntries(rows.map((r) => [r.label, r.value]));
  it("keeps each model's newest round, and reads every balance in the text", () => {
    expect(at(parseRounds(page))).toEqual({
      "Gemini 4 Carbon": 16000,
      "GPT-6 Astra": 13500,
      "Gemini 4 Argon": 13000,
      "GLM-5.3": 7800,
      "Claude Fable 5.1": 5700,
    });
  });
  it("takes the bundle's exact balances for a round with the same participants", () => {
    const runs = (o: Record<string, number>) =>
      Object.fromEntries(Object.entries(o).map(([k, final_value]) => [k, { final_value }]));
    const got = at(
      parseRounds(page, {
        "arena-2v2": runs({ "GPT-6 Astra": 1, "Claude Fable 5.1": 2 }),
        "arena-fable5": runs({ "Claude Fable 5 (Max reasoning)": 4244, "Claude Opus 4.8": 6196, "GPT-5.5": 8288 }),
      }),
    );
    expect(got).toMatchObject({
      "Claude Fable 5": 4244,
      "Claude Opus 4.8": 6196,
      "GPT-5.5": 8288,
      "GPT-6 Astra": 13500,
    });
  });
});
