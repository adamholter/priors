import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Snapshot } from "../data/types";
import { FINISHED_DAY } from "../data/finished-day";
import { defaultConfig } from "../engine";
import { renderShareCard } from "./og";

it("a share card draws the data it is given, also when new results land on the same day", async () => {
  const before = JSON.parse(
    gunzipSync(readFileSync(`data/snapshots/${FINISHED_DAY}.json.gz`)).toString("utf8"),
  ) as Snapshot;
  const index = defaultConfig(before);
  const points = async (s: Snapshot) =>
    (
      (await (await renderShareCard(s, index, { name: "" }, { chart: "cost", points: true })).json()) as {
        points: string[];
      }
    ).points;
  const first = await points(before),
    gone = first[0].split("@")[0];
  const after = { ...before, observations: before.observations.filter((o) => o.variantId.split("@")[0] !== gone) };
  expect(after.date).toBe(before.date);
  expect(first.length).toBeGreaterThan(5);
  expect((await points(after)).some((id) => id.split("@")[0] === gone)).toBe(false);
});
