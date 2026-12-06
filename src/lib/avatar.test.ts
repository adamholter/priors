import { describe, expect, it } from "vitest";
import { avatarSrc, fitWithin, serverAvatar } from "./avatar";

describe("avatarSrc", () => {
  it("asks Clerk's image host for twice the shown size", () => {
    expect(avatarSrc("https://img.clerk.com/abc", 36)).toBe("https://img.clerk.com/abc?width=72&height=72&fit=crop");
  });
  it("sends a stored upload through the site's resizer, at a width it makes", () => {
    expect(avatarSrc("https://x.convex.cloud/api/storage/1", 36)).toBe("/_next/image?url=https%3A%2F%2Fx.convex.cloud%2Fapi%2Fstorage%2F1&w=96&q=75");
    expect(avatarSrc("https://x.convex.cloud/api/storage/1", 80)).toContain("&w=256&");
  });
  it("leaves every other address alone", () => {
    expect(avatarSrc("https://example.com/me.png", 36)).toBe("https://example.com/me.png");
    expect(avatarSrc("https://x.convex.cloud.evil.com/api/storage/1", 36)).toBe("https://x.convex.cloud.evil.com/api/storage/1");
    expect(avatarSrc("not a url", 36)).toBe("not a url");
  });
});

describe("fitWithin", () => {
  it("shrinks the longer side to the limit and keeps the shape", () => {
    expect(fitWithin(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
    expect(fitWithin(1000, 3000, 600)).toEqual({ width: 200, height: 600 });
  });
  it("never enlarges", () => {
    expect(fitWithin(100, 80, 512)).toEqual({ width: 100, height: 80 });
  });
});

describe("serverAvatar", () => {
  it("keeps https photos on the known photo hosts", () => {
    expect(serverAvatar("https://img.clerk.com/abc")).toBe("https://img.clerk.com/abc");
    expect(serverAvatar("https://small-eel-326.convex.cloud/api/storage/1")).toBe("https://small-eel-326.convex.cloud/api/storage/1");
    expect(serverAvatar("https://lh3.googleusercontent.com/a/x")).toBe("https://lh3.googleusercontent.com/a/x");
  });
  it("drops any other address, so a share card never fetches one a page owner chose", () => {
    for (const url of ["http://img.clerk.com/abc", "https://169.254.169.254/latest", "http://localhost:3000/x", "https://img.clerk.com.evil.com/a", "https://x.convex.cloud:8443/a", "https://u:p@img.clerk.com/a", "file:///etc/passwd", "not a url", undefined])
      expect(serverAvatar(url)).toBeUndefined();
  });
});
