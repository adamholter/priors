import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Snapshot } from "@/data/types";
let sync: typeof import("./snapshot-sync");

const first = "2026-12-01T00:00:00Z",
  second = "2026-12-02T00:00:00Z",
  third = "2026-12-03T00:00:00Z";
const core = (generatedAt: string) => Response.json({ snapshot: { generatedAt } });
const meta = (generatedAt: string) => Response.json({ generatedAt, refreshing: false, canRefresh: false });
const request = vi.fn<typeof fetch>();
let stop: (() => void) | undefined;
beforeEach(async () => {
  vi.resetModules();
  sync = await import("./snapshot-sync");
  vi.useFakeTimers();
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { visibilityState: "visible", querySelectorAll: () => [] }),
  );
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("fetch", request.mockReset());
});
afterEach(() => {
  stop?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("skips the preview only while the navigation snapshot is fresh", () => {
  expect(sync.cachedCoreSnapshot()).toBeNull();
  const s = sync.rememberSnapshot({ generatedAt: first } as Snapshot);
  expect(sync.cachedCoreSnapshot()).toBe(s);
  vi.advanceTimersByTime(300_000);
  expect(sync.cachedCoreSnapshot()).toBeNull();
  expect(sync.cachedCoreSnapshot(first)).toBe(s);
  expect(sync.cachedCoreSnapshot(second)).toBeNull();
});

it("loads the version the page preloads once, and the latest when that version is gone", async () => {
  const latest = "/api/snapshot?view=core&packed=2",
    href = `${latest}&version=${encodeURIComponent(first)}`;
  Object.assign(document, { querySelectorAll: () => [{ getAttribute: () => href }] });
  request.mockResolvedValueOnce(core(first)).mockResolvedValueOnce(core(second));
  const initial = sync.loadCoreSnapshot();
  expect(sync.loadCoreSnapshot()).toBe(initial);
  expect((await initial).generatedAt).toBe(first);
  vi.advanceTimersByTime(300_000);
  expect((await sync.loadCoreSnapshot()).generatedAt).toBe(second);
  expect(request.mock.calls.map(([url]) => url)).toEqual([href, latest]);

  vi.resetModules();
  sync = await import("./snapshot-sync");
  request
    .mockReset()
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(core(second));
  expect((await sync.loadCoreSnapshot()).generatedAt).toBe(second);
  expect(request.mock.calls.map(([url]) => url)).toEqual([href, latest]);
});

it("shares a refresh, updates the navigation cache and ignores an older initial response", async () => {
  const slow = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(core(second));
  const initial = sync.loadCoreSnapshot();
  const a = sync.loadCoreSnapshot(second);
  expect(sync.loadCoreSnapshot(second)).toBe(a);
  const updated = await a;
  slow.resolve(core(first));
  expect(await initial).toBe(updated);
  expect(await sync.loadCoreSnapshot()).toBe(updated);
  expect(request).toHaveBeenCalledTimes(2);
});

it("pauses while hidden or offline and coalesces overlapping resume events", async () => {
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(core(third));
  const changed = vi.fn();
  Object.assign(document, { visibilityState: "hidden" });
  stop = sync.watchSnapshot({ version: second, interval: 60000, immediate: true, onSnapshot: changed });
  await vi.advanceTimersByTimeAsync(120000);
  Object.assign(navigator, { onLine: false });
  Object.assign(document, { visibilityState: "visible" });
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(120000);
  expect(request).not.toHaveBeenCalled();
  Object.assign(navigator, { onLine: true });
  window.dispatchEvent(new Event("online"));
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(120000);
  expect(request).toHaveBeenCalledTimes(1);
  pending.resolve(meta(third));
  await vi.advanceTimersByTimeAsync(0);
  expect(changed).toHaveBeenCalledWith({ generatedAt: third });
  expect(request).toHaveBeenCalledTimes(2);
  stop();
  await vi.advanceTimersByTimeAsync(60000);
  expect(request).toHaveBeenCalledTimes(2);
});

it("backs off on errors and returns to the normal interval after recovery", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  request
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(meta(third))
    .mockResolvedValueOnce(meta(third));
  stop = sync.watchSnapshot({ version: third, interval: 60000, immediate: true, onSnapshot: vi.fn() });
  await vi.advanceTimersByTimeAsync(179999);
  expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(60000);
  expect(request).toHaveBeenCalledTimes(4);
});

it("does not commit a mismatched version or keep failed requests", async () => {
  const next = "2026-12-04T00:00:00Z";
  const current = sync.rememberSnapshot({ generatedAt: third } as Snapshot);
  request.mockResolvedValueOnce(core(second)).mockResolvedValueOnce(core(next));
  await expect(sync.loadCoreSnapshot(next)).rejects.toThrow("version mismatch");
  expect(await sync.loadCoreSnapshot()).toBe(current);
  expect((await sync.loadCoreSnapshot(next)).generatedAt).toBe(next);
});

it("keeps the profile's delayed first check and ignores a response after disposal", async () => {
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise);
  stop = sync.watchSnapshot({ version: first, interval: 1800000, immediate: false, onSnapshot: vi.fn() });
  await vi.advanceTimersByTimeAsync(1799999);
  expect(request).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  stop();
  pending.resolve(meta(second));
  await vi.advanceTimersByTimeAsync(1800000);
  expect(request).toHaveBeenCalledTimes(1);
});

it("checks a broadcast against the server and never sends snapshot content", async () => {
  const postMessage = vi.fn(),
    close = vi.fn(),
    changed = vi.fn();
  let notify: (data: unknown) => void = () => {};
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      postMessage = postMessage;
      close = close;
      set onmessage(handler: (event: { data: unknown }) => void) {
        notify = (data) => handler({ data });
      }
    },
  );
  request.mockResolvedValueOnce(meta(second)).mockResolvedValueOnce(core(second));
  stop = sync.watchSnapshot({ version: first, interval: 60000, immediate: false, onSnapshot: changed });
  notify("invalid");
  notify(first);
  expect(request).not.toHaveBeenCalled();
  notify(third);
  await vi.advanceTimersByTimeAsync(0);
  expect(changed).toHaveBeenCalledWith({ generatedAt: second });
  expect(postMessage).toHaveBeenCalledWith(second);
  stop();
  expect(close).toHaveBeenCalledOnce();
});

it("falls back to a normal fetch if cross-tab storage is blocked", async () => {
  Object.assign(navigator, { locks: {} });
  Object.defineProperty(window, "caches", {
    get() {
      throw Error("blocked");
    },
  });
  request.mockResolvedValueOnce(core(second));
  expect((await sync.loadCoreSnapshot(second)).generatedAt).toBe(second);
  expect(request).toHaveBeenCalledTimes(1);
});

it("accepts a server-confirmed rollback and ignores a late response from before it", async () => {
  sync.rememberSnapshot({ generatedAt: second } as Snapshot);
  const slow = Promise.withResolvers<Response>();
  request.mockImplementation(async (url) =>
    String(url).includes("view=meta")
      ? meta(first)
      : String(url).includes(encodeURIComponent(third))
        ? slow.promise
        : core(first),
  );
  const earlier = sync.loadCoreSnapshot(third);
  const changed = vi.fn();
  stop = sync.watchSnapshot({ version: second, interval: 60000, immediate: true, onSnapshot: changed });
  await vi.advanceTimersByTimeAsync(0);
  expect(changed).toHaveBeenCalledWith({ generatedAt: first });
  slow.resolve(core(third));
  expect((await earlier).generatedAt).toBe(first);
  expect((await sync.loadCoreSnapshot()).generatedAt).toBe(first);
});
