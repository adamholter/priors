import { describe, expect, it, vi } from "vitest";
import { privateAnalyticsLocation, isNoiseException } from "./analytics";
import { DOM_GUARD_SCRIPT } from "./dom-guard";

describe("error tracking noise", () => {
  it("drops browser and extension noise, keeps real errors", () => {
    expect(isNoiseException({ $exception_values: ["Script error."] })).toBe(true);
    expect(isNoiseException({ $exception_values: ["AbortError: Transition was skipped. New ViewTransition started"] })).toBe(true);
    expect(isNoiseException({ $exception_values: ["ResizeObserver loop completed with undelivered notifications."] })).toBe(true);
    expect(isNoiseException({ $exception_values: ["NotFoundError: Failed to execute 'removeChild' on 'Node'"] })).toBe(false);
    expect(isNoiseException({ $exception_values: ["TypeError: x is undefined"] })).toBe(false);
    expect(isNoiseException(undefined)).toBe(false);
  });
});

it("keeps pageviews, ranking events and errors without recording sessions or every interaction", async () => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "test");
  vi.stubGlobal("window", { location: new URL("https://mypriors.com/rank"), addEventListener: vi.fn() });
  const sdk = { init: vi.fn(), capture: vi.fn(), captureException: vi.fn(), startSessionRecording: vi.fn() };
  vi.doMock("posthog-js", () => ({ default: sdk }));
  vi.resetModules();
  try {
    const { startAnalytics, reportError, track } = await import("./analytics");
    await startAnalytics();
    expect(sdk.init).toHaveBeenCalledWith("test", expect.objectContaining({
      capture_pageview: "history_change", capture_pageleave: false, autocapture: false,
      capture_dead_clicks: false, rageclick: false, capture_performance: false, disable_session_recording: true,
    }));
    const { before_send: send } = sdk.init.mock.calls[0][1];
    expect(send({ event: "$exception", properties: { $exception_values: ["TypeError"] } })).toBeTruthy();
    track("onboarding_completed");
    reportError(new Error("example"), "page");
    await Promise.resolve();
    expect(sdk.capture.mock.calls[0][0]).toBe("onboarding_completed");
    expect(sdk.captureException).toHaveBeenCalledOnce();
    expect(sdk.startSessionRecording).not.toHaveBeenCalled();
  } finally {
    vi.doUnmock("posthog-js");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

describe("page-translation guard", () => {
  it("skips removing a node that is no longer a child instead of throwing", () => {
    const P = { removeChild(c: { parentNode: unknown }) { if (c.parentNode !== this) throw new Error("NotFoundError"); return c; }, insertBefore(n: unknown) { return n; } };
    const g = globalThis as unknown as { Node: unknown; window: unknown };
    const saved = { Node: g.Node, window: g.window };
    function Node() { /* stand-in */ }
    Node.prototype = P;
    g.Node = Node; g.window = { dispatchEvent: () => true };
    try {
      new Function(DOM_GUARD_SCRIPT)();
      const parent = Object.create(P), stray = { parentNode: {} };
      expect(() => parent.removeChild(stray)).not.toThrow();
      expect(parent.removeChild({ parentNode: parent })).toBeTruthy();
    } finally { g.Node = saved.Node; g.window = saved.window; }
  });
});

describe("private analytics locations", () => {
  it("skips account pages and sign-in returns on any route", () => {
    for (const path of ["/admin", "/sign-in/sso-callback", "/claim?__clerk_status=complete", "/?code=sample", "/#access_token=sample", "/?q=abc&ID_TOKEN=sample"]) {
      expect(privateAnalyticsLocation(new URL(path, "https://example.org"))).toBe(true);
    }
  });
  it("leaves chart links, usernames and ordinary search queries alone", () => {
    for (const path of ["/administrator", "/?c=time-per-task&scheme=light#time-per-task", "/models?q=code", "/adamholter?hi=aa-ii"]) {
      expect(privateAnalyticsLocation(new URL(path, "https://example.org"))).toBe(false);
    }
  });
});
