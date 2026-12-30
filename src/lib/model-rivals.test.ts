import { expect, it } from "vitest";
import { rivalPlaces } from "./model-view";

it("compares a model with the leader and its nearest neighbours", () => {
  expect(rivalPlaces(0, 20)).toEqual([1, 2, 3]);
  expect(rivalPlaces(1, 20)).toEqual([0, 2, 3]);
  expect(rivalPlaces(9, 20)).toEqual([0, 8, 10]);
  expect(rivalPlaces(19, 20)).toEqual([0, 17, 18]);
  expect(rivalPlaces(-1, 20)).toEqual([]);
  expect(rivalPlaces(0, 1)).toEqual([]);
});
