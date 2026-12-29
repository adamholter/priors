import { expect, it } from "vitest";
import { formatBenchValue } from "./benchmark-format";

it("never prints a cost as free, and puts the sign before the dollar", () => {
  const usd = (v: number) => formatBenchValue({ unit: "usd" }, v);
  expect([0.000852, 0.0048, 0.01, 12.5, 16843.41, 0, -5.2, -1234].map(usd)).toEqual([
    "$0.00085",
    "$0.0048",
    "$0.01",
    "$12.50",
    "$16,843",
    "$0.00",
    "-$5.20",
    "-$1,234",
  ]);
});
