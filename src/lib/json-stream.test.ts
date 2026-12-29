import { describe, expect, it } from "vitest";
import { jsonPieces, jsonStream } from "./json-stream";

const rows = Array.from({ length: 1203 }, (_, i) => ({
  id: `m${i}`,
  score: i % 7 ? i / 3 : null,
  note: i % 5 ? undefined : 'é "quoted" \u2028',
}));

describe("jsonStream", () => {
  it.each([
    [
      "the dataset's shape",
      {
        snapshot: {
          date: "2026-12-25",
          observations: rows,
          series: [],
          labs: rows.slice(0, 3),
          gone: undefined,
          nested: { a: rows },
        },
        refreshing: false,
      },
    ],
    ["rows JSON turns into null", { list: [...Array(600).fill(undefined), () => 1, NaN] }],
    ["nothing", {}],
    ["only what JSON leaves out", { a: undefined, b: { c: undefined } }],
    ["a date", { at: new Date(0), in: { at: new Date(0) } }],
  ])("writes the same text as JSON.stringify: %s", async (_, value) => {
    expect([...jsonPieces(value)].join("")).toBe(JSON.stringify(value));
    expect(await new Response(jsonStream(value)).text()).toBe(JSON.stringify(value));
  });
  it("gives other work a turn between pieces", async () => {
    let turns = 0,
      on = true;
    const tick = () => {
      turns++;
      if (on) setImmediate(tick);
    };
    setImmediate(tick);
    await new Response(jsonStream({ rows })).text();
    on = false;
    expect(turns).toBeGreaterThan(3);
  });
});
