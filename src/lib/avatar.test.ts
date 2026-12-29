import { describe, expect, it } from "vitest";
import { avatarSrc, bannerSrc, fitWithin, photoRequest, serverAvatar } from "./avatar";

describe("avatarSrc", () => {
  it("leaves every other address alone", () => {
    expect(avatarSrc("https://example.com/me.png", 36)).toBe("https://example.com/me.png");
    expect(avatarSrc("https://x.convex.cloud.evil.com/api/storage/1", 36)).toBe(
      "https://x.convex.cloud.evil.com/api/storage/1",
    );
    expect(avatarSrc("not a url", 36)).toBe("not a url");
  });
});

describe("fitWithin", () => {
  it("shrinks the longer side to the limit and keeps the shape", () => {
    expect(fitWithin(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
    expect(fitWithin(1000, 3000, 600)).toEqual({ width: 200, height: 600 });
  });
});

describe("serverAvatar", () => {
  it("keeps https photos on the known photo hosts", () => {
    expect(serverAvatar("https://img.clerk.com/abc")).toBe("https://img.clerk.com/abc");
    expect(serverAvatar("https://small-eel-326.convex.cloud/api/storage/1")).toBe(
      "https://small-eel-326.convex.cloud/api/storage/1",
    );
    expect(serverAvatar("https://lh3.googleusercontent.com/a/x")).toBe("https://lh3.googleusercontent.com/a/x");
  });
  it("drops any other address, so a share card never fetches one a page owner chose", () => {
    for (const url of [
      "http://img.clerk.com/abc",
      "https://169.254.169.254/latest",
      "http://localhost:3000/x",
      "https://img.clerk.com.evil.com/a",
      "https://x.convex.cloud:8443/a",
      "https://u:p@img.clerk.com/a",
      "file:///etc/passwd",
      "not a url",
      undefined,
    ])
      expect(serverAvatar(url)).toBeUndefined();
  });
});

it("uses the same storage policy for profile resizes and share cards", () => {
  const photo = "https://small-eel-326.convex.cloud/api/storage/public-photo";
  expect(avatarSrc(photo, 36)).toBe(`/api/photo?url=${encodeURIComponent(photo)}&w=96`);
  const at = (path: string) => photoRequest(`https://mypriors.com${path}`),
    good = avatarSrc(photo, 36);
  expect(at(good)).toMatchObject({ url: photo, width: 96 });
  expect(bannerSrc(photo).srcSet).toContain("&w=640&q=75 640w");
  expect(serverAvatar(photo)).toBe(photo);
  for (const url of [
    photo.replace("small-eel-326", "another-deployment"),
    photo.replace("/api/storage/", "/other/"),
    photo + "/extra",
    photo + "?key=example",
  ]) {
    expect(serverAvatar(url)).toBeUndefined();
    expect(avatarSrc(url, 36)).not.toContain("/api/photo?");
    expect(bannerSrc(url)).toEqual({ src: url });
    expect(at(`/api/photo?url=${encodeURIComponent(url)}&w=96`)).toBeNull();
  }
  for (const other of [
    good.replace("w=96", "w=5000"),
    `${good}.0`,
    `${good}&x=1`,
    good.replace("%3A", ":"),
    `/api/photo?w=96&url=${encodeURIComponent(photo)}`,
    good.replace("&w", "%23a&w"),
    good.replace("&w", "%23&w"),
    good.replace("&w", "%3F&w"),
    good.replace("https", "HTTPS"),
    good.replace("=https", "=%20https"),
    good.replace("storage%2F", "storage%2Fx%2F..%2F"),
  ])
    expect(at(other)).toBeNull();
});
