import { describe, expect, it } from "vitest";
import { shortDay, shorten } from "./benchmark-header";

const ECI =
  "One capability score per model, fitted across many benchmarks so that models tested on different sets can be compared. Claude 3.5 Sonnet is set to 130 and GPT-5 to 150; intervals are 90% credible intervals. It uses each model's best score per benchmark, so a row is the model's best measured setting, not one reasoning effort. From Epoch AI.";
const LISAN =
  "Word chains: from each of 50 starting words, the model links real words that each differ from the last by one letter (added, removed or swapped), never repeating a word, for as long as it can. Valid steps per chain, summed over the 50 words.";

describe("shorten", () => {
  it("stops after a whole sentence, never inside one, when the first sentence fits", () => {
    const c = shorten(ECI, 175)!;
    expect(c.lead).toBe(
      "One capability score per model, fitted across many benchmarks so that models tested on different sets can be compared.",
    );
    expect(c.mid).toBe(false);
    expect(c.lead + c.rest).toBe(ECI);
  });
  it("cuts a very long first sentence at a clause and marks the cut", () => {
    const c = shorten(LISAN, 120)!;
    expect(c.mid).toBe(true);
    expect(c.lead.length).toBeLessThanOrEqual(120);
    expect(c.lead).not.toMatch(/[,;:]$/);
    expect(c.lead).not.toMatch(/\b(the|a|of|by|that|each|from|with)$/i);
    expect(c.lead + c.rest).toBe(LISAN);
  });
});

describe("shortDay", () => {
  it("keeps the year when it differs", () => {
    expect(shortDay("2025-03-15", "2026-11-28")).toBe("Mar 15, 2025");
  });
});
