import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { applyDelta, coreHash, diffText, nothingNew } from "./core-delta";

const through = (a: string, b: string) => applyDelta(a, JSON.parse(JSON.stringify(diffText(a, b))));

it("gives back the new text exactly, whatever changed", () => {
  // A fixed sequence, so a failure repeats.
  let seed = 7;
  const next = (n: number) => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) % n;
  const piece = () =>
    ['{"id":"gpt-6","value":', String(next(100000) / 7), "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1", "é漢字😀", '","'][
      next(5)
    ];
  for (let round = 0; round < 60; round++) {
    const a = Array.from({ length: next(400) }, piece).join("");
    let b = a;
    for (let edit = 0; edit < next(12); edit++) {
      const at = next(b.length + 1),
        to = Math.min(b.length, at + next(60)),
        from = next(b.length + 1);
      b = [
        b.slice(0, at) + piece() + b.slice(to),
        b.slice(0, at) + b.slice(from, from + 200) + b.slice(at),
        b.slice(at) + b.slice(0, at),
      ][next(3)];
    }
    expect(through(a, b)).toBe(b);
  }
  for (const [a, b] of [
    ["", ""],
    ["", "new"],
    ["old", ""],
    ["😀".repeat(40), "\ud83d" + "😀".repeat(40)],
  ])
    expect(through(a, b)).toBe(b);
});

it("names copies instead of repeating them", () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({
      id: createHash("md5").update(`${i}`).digest("hex"),
      value: i,
    })),
    a = JSON.stringify(rows);
  rows[40].value = -1;
  rows.splice(3000, 1);
  const b = JSON.stringify(rows),
    d = diffText(a, b);
  expect(JSON.stringify(d).length).toBeLessThan(400);
  expect(applyDelta(a, d)).toBe(b);
});

it("hashes as Node does, and an unchanged dataset is one copy", async () => {
  const text = "données 😀",
    hash = createHash("sha256").update(text).digest("hex");
  expect(await coreHash(text)).toBe(hash);
  expect(applyDelta(text, JSON.parse(JSON.stringify(nothingNew(hash))))).toBe(text);
});
