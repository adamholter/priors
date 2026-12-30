import { expect, it } from "vitest";
import { chainVersions } from "./benchmark-versions";
import type { Benchmark } from "./types";

it("chains Artificial Analysis Index releases in version order, and leaves its sub-scores alone", () => {
  const bench = (id: string) => ({ id, name: id, sourceId: "aa", versionPolicy: { kind: "fresh" } }) as Benchmark;
  const chained = chainVersions(
    [
      "aa-intelligence-index-v5.10",
      "aa-intelligence-index-v5.0.2",
      "aa-intelligence-index-v5.1",
      "aa-coding-index",
    ].map(bench),
  );
  const older = Object.fromEntries(
    chained.map((b) => [b.id, b.versionPolicy?.kind === "fresh" ? b.versionPolicy.supersedes : null]),
  );
  expect(older).toEqual({
    "aa-intelligence-index-v5.0.2": undefined,
    "aa-intelligence-index-v5.1": "aa-intelligence-index-v5.0.2",
    "aa-intelligence-index-v5.10": "aa-intelligence-index-v5.1",
    "aa-coding-index": undefined,
  });
});
