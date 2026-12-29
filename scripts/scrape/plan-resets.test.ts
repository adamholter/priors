import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  fetchPlanResets,
  parseClaudeResets,
  parseCodexResets,
  parseGeminiResets,
  parsePromoEnd,
  PLAN_PROMOS,
  withKeptResets,
} from "./plan-resets";
import { planResetBoosts } from "../../src/data/plan-resets";
import type { ScrapeContext, Snapshot } from "../../src/data/types";

const fixture = (f: string) => readFileSync(path.join(__dirname, "fixtures", f), "utf8");

describe("plan reset sources", () => {
  it("reads every Codex reset with its time and type", () => {
    const events = parseCodexResets(fixture("opentherank-codex-reset.html"));
    expect(events).toHaveLength(69);
    expect(events.filter((e) => e.kind === "banked")).toHaveLength(8);
    expect(events.filter((e) => e.kind === "reset")).toHaveLength(59);
    expect(events.filter((e) => e.kind === "both")).toHaveLength(2);
    expect(events[0]).toMatchObject({ at: "2025-09-17T04:02:52.000Z", kind: "reset" });
    expect(events.at(-1)?.at).toBe("2026-10-28T06:29:38.078Z");
    expect(events.map((e) => e.at)).toEqual([...events.map((e) => e.at)].sort());
  });

  it("reads Claude's resets and leaves out policy changes", () => {
    const events = parseClaudeResets(JSON.parse(fixture("claude-resets.json")));
    expect(events).toHaveLength(14);
    expect(events.filter((e) => e.kind === "banked")).toHaveLength(1);
    expect(events.some((e) => /affected/i.test(e.scope ?? ""))).toBe(true);
  });

  it("marks Claude's Fable 5.2 grant as a Fable-only refill, and a full banked reset as a full one", () => {
    const file = {
      providers: {
        claude: {
          events: [
            ...Array.from({ length: 5 }, (_, i) => ({
              date: `2026-0${i + 1}-01T00:00:00Z`,
              kind: "reset",
              scope: "all",
            })),
            {
              date: "2026-11-09T19:21:45Z",
              kind: "reset",
              resetType: "banked",
              scope: "paid plans",
              note: "Eligible paid accounts get a Fable 5.2 reset grant: Max/Ultra ... receive 1-3 by paid tenure. Each restores only Fable usage on the weekly meter; other weekly usage stays spent.",
            },
            {
              date: "2026-11-10T21:59:58Z",
              kind: "reset",
              resetType: "banked",
              scope: "Pro, Max, Ultra + Team",
              note: "One free full reset for all Pro, Max, Ultra and Team users, across all models and limits, including Fable resets that did little.",
            },
          ],
        },
      },
    };
    const events = parseClaudeResets(file);
    expect(events.slice(-2).map((e) => [e.kind, e.refills])).toEqual([
      ["banked", "fable"],
      ["banked", undefined],
    ]);
  });

  it("reads Antigravity's Gemini resets from claude-resets.com's Gemini list, at the announcing post's time", () => {
    const events = parseGeminiResets(JSON.parse(fixture("gemini-resets.json")));
    expect(events).toHaveLength(19);
    expect(events[0].at).toBe("2026-05-21T05:25:12.000Z");
    expect(events.find((e) => e.at.startsWith("2026-11-26"))).toMatchObject({
      at: "2026-11-26T07:19:24.000Z",
      kind: "reset",
      url: "https://x.com/_mohansolo/status/2125851902009311306",
    });
    const boost = planResetBoosts({
      date: "2026-12-07",
      generatedAt: "2026-12-07T12:00:00Z",
      planResets: [{ labId: "google", plan: "Google AI (Antigravity)", source: "x", url: "x", events }],
    } as unknown as Snapshot).get("google")!;
    expect(boost.resets).toBeGreaterThan(1);
  });
  it("refuses a page or file that no longer has the data, instead of reading it as 'no resets'", () => {
    expect(() => parseCodexResets("<html>new design</html>")).toThrow(/page changed/);
    expect(() => parseClaudeResets({ providers: {} })).toThrow(/unexpected/);
    expect(() => parseClaudeResets({ providers: { claude: { events: [] } } })).toThrow(/file changed/);
    expect(() => parseGeminiResets({})).toThrow(/no Gemini list/);
    expect(() => parseGeminiResets({ providers: { gemini: { events: [] } } })).toThrow(/file changed/);
  });

  it("adds the holiday reset until the tracker lists it, then keeps the tracker's one", () => {
    const old = { at: "2026-11-10T21:59:58.000Z", kind: "banked" as const },
      theirs = { at: "2026-12-21T19:36:00.000Z", kind: "banked" as const, url: "https://x.com/ClaudeDevs/status/1" };
    expect(withKeptResets("anthropic", [old]).map((e) => e.at)).toEqual([old.at, "2026-12-21T19:00:00.000Z"]);
    expect(withKeptResets("anthropic", [old, theirs])).toEqual([old, theirs]);
    expect(withKeptResets("openai", [old])).toEqual([old]);
  });

  it("keeps the labs that worked and names the ones that failed, reading the Claude and Gemini file once", async () => {
    let reads = 0;
    const both = JSON.stringify({
      ...JSON.parse(fixture("claude-resets.json")),
      providers: {
        ...JSON.parse(fixture("claude-resets.json")).providers,
        ...JSON.parse(fixture("gemini-resets.json")).providers,
      },
    });
    const ctx = (claude: () => string) =>
      ({
        now: "",
        log: () => {},
        fetchText: async (url: string) => {
          if (url.includes("claude-resets")) {
            reads++;
            return claude();
          }
          return fixture("opentherank-codex-reset.html");
        },
      }) as unknown as ScrapeContext;
    const ok = await fetchPlanResets(ctx(() => both));
    expect([ok.resets.map((x) => x.labId), ok.failed, reads]).toEqual([["anthropic", "google", "openai"], [], 1]);
    const down = await fetchPlanResets(
      ctx(() => {
        throw new Error("down");
      }),
    );
    expect([down.resets.map((x) => x.labId), down.failed.sort()]).toEqual([["openai"], ["anthropic", "google"]]);
    await expect(
      fetchPlanResets({
        ...ctx(() => ""),
        fetchText: async () => {
          throw new Error("down");
        },
      } as unknown as ScrapeContext),
    ).rejects.toThrow(/no reset history/);
  });
});

describe("the holiday promotion's end", () => {
  const promo = PLAN_PROMOS.anthropic[0],
    page = (end: string) =>
      `<p>From December 21, 2026 at 11am PT to <b>${end}</b> PT, your usage goes twice as far</p>`;
  it("reads the end from Anthropic's terms, an extension included", () => {
    expect(parsePromoEnd(page("January 3, 2027 at 4pm"), promo)).toBe(promo.until);
    expect(parsePromoEnd(page("January 10, 2027 at 4pm"), promo)).toBe("2027-01-11T00:00:00.000Z");
    for (const bad of ["", page("soon"), page("January 3, 2029 at 4pm"), page("December 1, 2026 at 4pm")])
      expect(parsePromoEnd(bad, promo)).toBeUndefined();
  });
});
