import { describe, expect, it } from "vitest";
import { bodyHash } from "./fetch-record";
import { parsePersonality, PERSONALITY_PAIR } from "./sources/aa-personality";

const idx = {
  expressiveness: 88,
  organization: 77,
  informativeness: 91,
  transparency: 88,
  warmth: 80,
  conviction: 74,
  imagination: 94,
  slop: 21.4,
};
const iv = Object.fromEntries(Object.entries(idx).map(([k, v]) => [k, { lower: v - 2, upper: v + 2 }]));
const record = `{"id":"f0aa413f-e8ae-4fcd-9c48-0e049f4f3128","slug":"claude-opus-5-5","name":"Claude Opus 5.5 (Max)","shortName":"Opus","creator":{"id":"x","slug":"anthropic","name":"Anthropic"},"isReasoning":true,"judged":{"scores":{"slop":1069.39},"cis":{"slop":{"lower":1036,"upper":1101}},"indexScores":${JSON.stringify(idx)},"indexIntervals":${JSON.stringify(iv)}},"means":{"wordCount":570}}`;
const rsc = `a:["$",{"models":[${record}]}]`;

describe("AA-PersonalityBench", () => {
  it("emits one row per index with intervals, and keeps the slop trait and characteristics in details", () => {
    const r = parsePersonality(rsc);
    expect(r.benchmarks).toHaveLength(8);
    expect(r.rows).toHaveLength(8);
    const slop = r.rows.find((x) => x.benchmarkId === "aa-personality-slop")!;
    expect(slop).toMatchObject({ value: 21.4, effort: "max", ci: [19.4, 23.4] });
    expect(slop.details).toMatchObject({ traitElo: { slop: 1069.39 }, characteristics: { wordCount: 570 } });
    expect(r.benchmarks.find((b) => b.id === "aa-personality-slop")!.higherIsBetter).toBe(false);
  });
  it("describes sycophancy under Transparency, where AA scores it inverted, and not under Warmth", () => {
    const description = (id: string) => parsePersonality(rsc).benchmarks.find((b) => b.id === id)!.description;
    expect(description("aa-personality-warmth")).not.toMatch(/sycophan/i);
    expect(description("aa-personality-transparency")).toContain("non-sycophantic");
  });
  it("fails loudly when the payload carries no model records", () => {
    expect(() => parsePersonality("nothing here")).toThrow(/no model records/);
  });
  it("compares the page without the random pair its Shuffle widget opens on", () => {
    const page = (a: string, b: string, x: string, y: string) =>
      Buffer.from(
        `<script>self.__next_f.push([1,"5:[\\"$\\",\\"$L1\\",null,{\\"initialPair\\":{\\"a\\":\\"${a}\\",\\"b\\":\\"${b}\\"},\\"locale\\":\\"en\\"}]\\n6:{\\"initialPair\\":{\\"a\\":\\"${x}\\",\\"b\\":\\"${y}\\"},\\"score\\":88}\\n"])</script>`,
      );
    const one = page(
      "2f3c4dc9-a450-4303-8697-0237257cf08f",
      "ff2f3f3d-783f-4e27-8a39-47237501a313",
      "deepseek-v4-1-flash-1017",
      "claude-opus-5-5",
    );
    const two = page(
      "f151fd0b-2139-40cf-a3ec-995e8cedc592",
      "59627802-1546-422c-9a65-65b61c022d36",
      "gpt-6-3-astra",
      "grok-4-7",
    );
    expect(bodyHash(one)).not.toBe(bodyHash(two));
    expect(bodyHash(one, PERSONALITY_PAIR)).toBe(bodyHash(two, PERSONALITY_PAIR));
    // A score that moves still shows.
    expect(bodyHash(one, PERSONALITY_PAIR)).not.toBe(
      bodyHash(Buffer.from(one.toString().replace("88", "89")), PERSONALITY_PAIR),
    );
  });
});
