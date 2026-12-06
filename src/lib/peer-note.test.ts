import { describe, expect, it } from "vitest";
import { peerNote } from "./peer-note";

const name = (id: string) => id.split("@")[0].toUpperCase();
describe("peerNote", () => {
  it("says nothing for measured or effort-adjusted values", () => {
    expect(peerNote({ estimateKind: "effort" }, name)).toBeUndefined();
    expect(peerNote({}, name)).toBeUndefined();
  });
});
