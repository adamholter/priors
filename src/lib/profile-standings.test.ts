import { expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { computeIndex, PAGE_VIEW, rankingRows } from "@/engine";
import { defaultScoreMix } from "@/onboarding/defaults";
import { profileStandings } from "./profile-standings";
import { indexSummary } from "./site-meta";

// The page's creator checks an edit by opening the page: a kept answer must never outlive what it was made from.
it("keeps an answer only for the same index and the same imported benchmarks", async () => {
  const s = (await loadSnapshot())!, index = defaultScoreMix(s), first = profileStandings(s, [], index);
  expect(first).toEqual({ summary: indexSummary(s, index), leaders: rankingRows(computeIndex(s, { ...index, variants: "all" }, PAGE_VIEW).ranked, index).slice(0, 10).map((r) => ({ id: r.model.id, name: r.model.name, score: r.score })) });
  expect(profileStandings(s, [], structuredClone(index))).toBe(first);
  const hidden = profileStandings(s, [], { ...index, excludeModels: [first.leaders[0].id] });
  expect(hidden.leaders.map((r) => r.id)).not.toContain(first.leaders[0].id);
  const last = s.models.find((m) => m.id === first.leaders[9].id)!, benchmark = { ...s.benchmarks.find((b) => Object.keys(index.weights).includes(b.id))!, id: "own-bench", name: "Own bench" };
  const own = { ...index, weights: { "own-bench": 1 }, required: [], optional: undefined };
  const at = (value: number) => profileStandings(s, [{ benchmark, rows: [{ modelLabel: last.name, value, sourceUrl: "" }, { modelLabel: s.models.find((m) => m.id === first.leaders[0].id)!.name, value: 50, sourceUrl: "" }] }], own).leaders[0]?.id;
  expect([at(90), at(10)]).toEqual([last.id, first.leaders[0].id]);
});
