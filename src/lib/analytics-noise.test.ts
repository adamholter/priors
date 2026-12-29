import { describe, expect, it, vi } from "vitest";
import { privateAnalyticsLocation, isNoiseException, REPLAY_SAMPLE_RATE, shouldSampleReplay } from "./analytics";
import { DOM_GUARD_SCRIPT } from "./dom-guard";

describe("error tracking noise", () => {
  it("drops browser and extension noise, keeps real errors", () => {
    expect(isNoiseException({ $exception_values: ["Script error."] })).toBe(true);
    expect(
      isNoiseException({ $exception_values: ["AbortError: Transition was skipped. New ViewTransition started"] }),
    ).toBe(true);
    expect(
      isNoiseException({ $exception_values: ["ResizeObserver loop completed with undelivered notifications."] }),
    ).toBe(true);
    expect(isNoiseException({ $exception_values: ["NotFoundError: Failed to execute 'removeChild' on 'Node'"] })).toBe(
      false,
    );
    expect(isNoiseException({ $exception_values: ["TypeError: x is undefined"] })).toBe(false);
    expect(isNoiseException(undefined)).toBe(false);
  });
  it("drops errors thrown only by injected scripts, and keeps ours and those without a stack", () => {
    const error = (...files: (string | undefined)[]) => ({
      $exception_values: ["Cannot read properties of undefined (reading 'r')"],
      $exception_list: [{ stacktrace: { frames: files.map((filename) => ({ filename })) } }],
    });
    expect(isNoiseException(error("<anonymous>"))).toBe(true);
    expect(isNoiseException(error("<anonymous>", undefined))).toBe(true);
    expect(isNoiseException(error("<anonymous>", "https://mypriors.com/_next/static/immutable/chunks/a.js"))).toBe(
      false,
    );
    expect(isNoiseException(error())).toBe(false);
  });
});

describe("session replay sampling", () => {
  it("samples at the configured rate and persists per session", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    expect(shouldSampleReplay(storage, () => REPLAY_SAMPLE_RATE - 0.01)).toBe(true);
    // Subsequent checks in the same session keep the persisted decision regardless of rng.
    expect(shouldSampleReplay(storage, () => 0.99)).toBe(true);
    store.clear();
    expect(shouldSampleReplay(storage, () => REPLAY_SAMPLE_RATE + 0.01)).toBe(false);
    expect(shouldSampleReplay(storage, () => 0)).toBe(false);
    // Falls back cleanly if storage throws.
    const broken = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    };
    expect(shouldSampleReplay(broken, () => 0.01)).toBe(true);
    expect(shouldSampleReplay(broken, () => 0.99)).toBe(false);
  });
});

it("stops recording on private pages and starts again after them", async () => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "test");
  const page = {
    location: new URL("https://mypriors.com/rank"),
    addEventListener: vi.fn(),
    setTimeout: vi.fn(),
    sessionStorage: { getItem: () => "0", setItem: vi.fn() },
  };
  vi.stubGlobal("window", page);
  const sdk = { init: vi.fn(), startSessionRecording: vi.fn(), stopSessionRecording: vi.fn() };
  vi.doMock("posthog-js", () => ({ default: sdk }));
  vi.resetModules();
  try {
    await (await import("./analytics")).startAnalytics();
    const { before_send: send } = sdk.init.mock.calls[0][1];
    send({ event: "$rageclick" });
    expect(sdk.startSessionRecording).toHaveBeenCalledTimes(1);
    page.location = new URL("https://mypriors.com/sign-in");
    expect(send({ event: "$pageview" })).toBeNull();
    expect(send({ event: "$snapshot" })).toBeNull();
    expect(sdk.stopSessionRecording).toHaveBeenCalledTimes(1);
    page.location = new URL("https://mypriors.com/rank");
    expect(send({ event: "$pageview" })).toBeTruthy();
    expect(sdk.startSessionRecording).toHaveBeenCalledTimes(2);
  } finally {
    vi.doUnmock("posthog-js");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

describe("page-translation guard", () => {
  it("skips removing a node that is no longer a child instead of throwing", () => {
    const P = {
      removeChild(c: { parentNode: unknown }) {
        if (c.parentNode !== this) throw new Error("NotFoundError");
        return c;
      },
      insertBefore(n: unknown) {
        return n;
      },
    };
    const g = globalThis as unknown as { Node: unknown; window: unknown };
    const saved = { Node: g.Node, window: g.window };
    function Node() {
      /* stand-in */
    }
    Node.prototype = P;
    g.Node = Node;
    g.window = { dispatchEvent: () => true };
    try {
      new Function(DOM_GUARD_SCRIPT)();
      const parent = Object.create(P),
        stray = { parentNode: {} };
      expect(() => parent.removeChild(stray)).not.toThrow();
      expect(parent.removeChild({ parentNode: parent })).toBeTruthy();
    } finally {
      g.Node = saved.Node;
      g.window = saved.window;
    }
  });
});

describe("private analytics locations", () => {
  it("skips account pages and sign-in returns on any route", () => {
    for (const path of [
      "/admin",
      "/sign-in/sso-callback",
      "/claim?__clerk_status=complete",
      "/?code=sample",
      "/#access_token=sample",
      "/?q=abc&ID_TOKEN=sample",
    ]) {
      expect(privateAnalyticsLocation(new URL(path, "https://example.org"))).toBe(true);
    }
  });
  it("leaves chart links, usernames and ordinary search queries alone", () => {
    for (const path of [
      "/administrator",
      "/?c=time-per-task&scheme=light#time-per-task",
      "/models?q=code",
      "/adamholter?hi=aa-ii",
    ]) {
      expect(privateAnalyticsLocation(new URL(path, "https://example.org"))).toBe(false);
    }
  });
});
