import { describe, expect, it } from "vitest";
import { cleanHandle, pageFromAccount, readIntent, suggestedHandle } from "./publish-intent";

const NOW = 1_800_000_000_000,
  MARK = "0123456789abcdef",
  at = (ms: number, handle: unknown = "ada", mark: unknown = MARK) => JSON.stringify({ handle, at: NOW - ms, mark });
describe("publish intent", () => {
  it("holds for a sign-in, not longer, and never from the future or from junk", () => {
    expect(readIntent(at(60_000), NOW)).toEqual({ handle: "ada", mark: MARK });
    expect(readIntent(at(16 * 60_000), NOW)).toBeNull();
    expect(readIntent(at(-60_000), NOW)).toBeNull();
    for (const s of [
      null,
      "",
      "x",
      "{}",
      "null",
      '{"at":"1"}',
      at(0, "ada", null),
      at(0, "ada", "short"),
      at(0, "ada", "../../../../evil"),
    ])
      expect(readIntent(s, NOW)).toBeNull();
  });
  it("cleans the name, and allows none: the account's is offered then", () => {
    expect(readIntent(at(0, "Ada L!"), NOW)).toMatchObject({ handle: "adal" });
    expect(readIntent(at(0, 7), NOW)).toMatchObject({ handle: "" });
    expect(cleanHandle("A".repeat(40))).toHaveLength(30);
  });
  it("starts a page from the sign-in account", () => {
    const user = {
      firstName: "Ada",
      lastName: "L",
      externalAccounts: [{ provider: "oauth_google", imageUrl: "https://g/p.png" }],
    };
    expect(pageFromAccount(user, "ada")).toEqual({ displayName: "Ada L", avatarUrl: "https://g/p.png" });
    expect(suggestedHandle(user)).toBe("ada");
    expect(pageFromAccount({ externalAccounts: [] }, "ada")).toEqual({ displayName: "ada", avatarUrl: undefined });
  });
});
