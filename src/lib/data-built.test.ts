import { describe, expect, it } from "vitest";
import { reshare } from "./data-built";

describe("reshare", () => {
  it("makes equal arrays one array and leaves every value as it was", () => {
    const rows = JSON.parse(
      JSON.stringify([
        { id: 1, mix: [{ a: 1 }] },
        { id: 2, mix: [{ a: 1 }] },
        { id: 3, mix: [{ a: 2 }] },
      ]),
    ) as { id: number; mix: { a: number }[] }[];
    const out = reshare(rows, ["mix"]);
    expect(out).toEqual(rows);
    expect(out[0].mix).toBe(out[1].mix);
    expect(out[0].mix).not.toBe(out[2].mix);
  });
});
