import { describe, expect, it } from "vitest";
import { shouldReload } from "./stale-chunk";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const missing = Object.assign(new Error("Failed to load chunk /_next/static/chunks/abc.js from module 123"), {
  name: "ChunkLoadError",
});

describe("a script the new build no longer has", () => {
  it("reloads once, and not again within a minute", () => {
    const storage = store();
    expect(shouldReload(missing, { online: true, now: 1e12, storage })).toBe(true);
    expect(shouldReload(missing, { online: true, now: 1e12 + 5_000, storage })).toBe(false);
    expect(shouldReload(missing, { online: true, now: 1e12 + 61_000, storage })).toBe(true);
  });
  it("leaves other errors, an offline browser and blocked storage alone", () => {
    expect(shouldReload(new TypeError("x is undefined"), { online: true, now: 1, storage: store() })).toBe(false);
    expect(shouldReload(undefined, { online: true, now: 1, storage: store() })).toBe(false);
    expect(shouldReload(missing, { online: false, now: 1e12, storage: store() })).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {},
    };
    expect(shouldReload(missing, { online: true, now: 1e12, storage: blocked })).toBe(false);
  });
});
