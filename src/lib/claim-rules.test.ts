import { describe, expect, it } from "vitest";
import { autoGrants } from "../../convex/claimRules";

describe("autoGrants", () => {
  const ok = { hasPage: true, declinedBefore: false, accessRemoved: false };
  it("grants every claim from an account with a page", () => expect(autoGrants(ok)).toBe(true));
  it("leaves it for Adam once he has said no", () => {
    expect(autoGrants({ ...ok, hasPage: false })).toBe(false);
    expect(autoGrants({ ...ok, declinedBefore: true })).toBe(false);
    expect(autoGrants({ ...ok, accessRemoved: true })).toBe(false);
  });
});
