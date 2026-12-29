import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import {
  MIN_USERS,
  T3_PAYLOAD_VERSION,
  T3_TURN_TIME_ID,
  sharedTelemetry,
  parseT3Telemetry,
  type T3Payload,
} from "./sources/t3-telemetry";

const payload = JSON.parse(readFileSync(path.join(__dirname, "fixtures/t3-telemetry.json"), "utf8")) as T3Payload;

describe("T3 Code telemetry by effort", () => {
  const { rows, benchmarks } = parseT3Telemetry(payload);
  const of = (label: string) => rows.filter((r) => r.modelLabel === label);
  it("reads Gemini's effort from its model id, so every Hydrogen effort shows, each with its user count", () => {
    expect(benchmarks[0]).toMatchObject({ id: T3_TURN_TIME_ID, higherIsBetter: false, eligibleForDefault: false });
    expect(
      of("gemini-4-hydrogen")
        .map((r) => r.effort)
        .sort(),
    ).toEqual(["high", "low", "medium", "xhigh"]);
    for (const r of rows) {
      expect((r.details as { users: number }).users).toBeGreaterThanOrEqual(MIN_USERS);
      expect(r.durationSec).toBeCloseTo(r.value * 60, 0);
    }
  });
  it("leaves turns with no recorded effort out where a model has explicit efforts, and keeps them where it has none", () => {
    expect(of("claude-opus-5-5").every((r) => r.effort)).toBe(true);
    expect(of("composer-2.5")).toEqual([expect.objectContaining({ effortUnstated: true })]);
  });
  it("keeps a thousand explicit-effort turns as efforts even when unstated turns outnumber them twenty to one (Hydrogen, 27 November)", () => {
    const eff = (name: string, n: number, u: number) =>
      [name, n, u, 200, 150, 400, 900, n, 1e5, 9e5, 0, 900, u, n, 1e5, 9e5, 0, 900, u] as never;
    const day = {
      ...payload,
      rows: [
        ...payload.rows.filter(([b]) => b !== "gemini-4-hydrogen"),
        [
          "gemini-4-hydrogen",
          198389,
          [
            eff("medium", 2353, 86),
            eff("xhigh", 1197, 54),
            eff("", 191246, 9483),
            eff("low", 445, 40),
            eff("high", 3148, 161),
          ],
        ],
      ],
    } as T3Payload;
    expect(
      parseT3Telemetry(day)
        .rows.filter((r) => r.modelLabel === "gemini-4-hydrogen")
        .map((r) => r.effort)
        .sort(),
    ).toEqual(["high", "low", "medium", "xhigh"]);
    // A stray few hundred stay noise: 300 explicit beside 20,000 unstated.
    const few = {
      ...payload,
      rows: [
        ...payload.rows.filter(([b]) => b !== "gemini-4-hydrogen"),
        ["gemini-4-hydrogen", 20300, [eff("", 20000, 900), eff("high", 300, 9)]],
      ],
    } as T3Payload;
    expect(parseT3Telemetry(few).rows.filter((r) => r.modelLabel === "gemini-4-hydrogen")).toEqual([
      expect.objectContaining({ effortUnstated: true }),
    ]);
  });
  it("keeps only distinct shared samples and matches weekly token counts to the exact effort", () => {
    const columns = "model effort turns installs avg_s median_s p90_s fresh cached written output"
      .split(" ")
      .map((name) => ({ name }));
    const sample = (id: string, effort: string, n: number, u: number) => [
      id,
      effort,
      n,
      u,
      122,
      100,
      260,
      900,
      1000,
      0,
      90,
    ];
    const month = {
      fetchedAt: "2026-12-11T04:00:00Z",
      columns,
      rows: [
        sample("gpt-6.3-astra", "high", 557, 5),
        sample("gpt-6.3-astra", "max", 99, 4),
        sample("gpt-6.3-astra", "persistent", 30, 5),
        sample("gemini-4-neon", "high", 999, 300),
        sample("gemini-4-neon-high", "", 500, 99),
        sample("gemini-4-hydrogen-medium", "", 120, 10),
      ],
    };
    const week = {
      ...month,
      rows: [sample("gpt-6.3-astra", "high", 201, 5), sample("gemini-4-neon-high", "", 250, 40)],
    };
    const data = sharedTelemetry(month, week);
    expect(data).toMatchObject({
      version: T3_PAYLOAD_VERSION,
      start: "2026-11-11",
      end: "2026-12-10",
      tokenStart: "2026-12-04",
    });
    expect(data.rows.find(([id]) => id === "gpt-6.3-astra")![2].map((r) => [r[0], r[1], r[2], r[13]])).toEqual([
      ["high", 557, 5, 201],
      ["persistent", 30, 5, undefined],
    ]);
    expect(data.rows.find(([id]) => id === "gemini-4-neon")![2].map((r) => [r[0], r[1], r[2], r[13]])).toEqual([
      ["high", 999, 300, undefined],
    ]);
    expect(data.rows.find(([id]) => id === "gemini-4-hydrogen")![2][0][0]).toBe("medium");
    expect(() => sharedTelemetry({ ...month, columns: columns.slice(1) })).toThrow(/columns/);
    expect(
      sharedTelemetry(month, { ...week, fetchedAt: "2026-12-10" }).rows.find(
        ([id]) => id === "gpt-6.3-astra",
      )![2][0][13],
    ).toBeUndefined();
  });
  it("prices tokens from the last week, falling back to the full window when the week is thin", () => {
    const full = [480, 1200, 2_400_000, 40_000, 7100, 35];
    const efforts = (recent: number[]) => [["high", 500, 40, 200, 30, 400, 7000, ...full, ...recent]];
    const p: T3Payload = {
      ...payload,
      tokenStart: "2026-11-25",
      rows: [
        ...payload.rows.slice(0, 10),
        ["kimi-k3", 500, efforts([90, 600, 2_500_000, 30_000, 7000, 12])],
        ["glm-5.3-flash", 500, efforts([20, 1, 2, 3, 4, 9])],
      ] as T3Payload["rows"],
    };
    const at = (label: string) =>
      parseT3Telemetry(p).rows.find((r) => r.modelLabel === label)?.details as Record<string, unknown>;
    expect(at("kimi-k3")).toMatchObject({
      perTurn: { fresh: 600, cached: 2_500_000, written: 30_000, output: 7000 },
      tokenTurns: 90,
      tokenUsers: 12,
      tokenWindow: `2026-11-25 to ${payload.end}`,
    });
    expect(at("glm-5.3-flash")).toMatchObject({
      perTurn: { fresh: 1200, output: 7100 },
      tokenTurns: 480,
      tokenWindow: `${payload.start} to ${payload.end}`,
    });
  });
  it("carries the average turn's tokens by kind where enough turns have token counts, and none from an older payload", () => {
    const efforts = (tokens: number[] | []) => [["high", 500, 40, 200, 30, 400, 7000, ...tokens]];
    const p: T3Payload = {
      ...payload,
      rows: [
        ...payload.rows.slice(0, 10),
        ["kimi-k3", 500, efforts([480, 1200, 2_400_000, 40_000, 7100, 35])],
        ["glm-5.3-flash", 500, efforts([12, 1, 2, 3, 4, 9])],
        ["gemini-4-hydrogen", 500, efforts([42, 1, 2, 3, 4, 2])],
      ] as T3Payload["rows"],
    };
    const at = (label: string) =>
      parseT3Telemetry(p).rows.find((r) => r.modelLabel === label)?.details as {
        perTurn?: unknown;
        tokenTurns?: number;
      };
    expect(at("kimi-k3")).toMatchObject({
      perTurn: { fresh: 1200, cached: 2_400_000, written: 40_000, output: 7100 },
      tokenTurns: 480,
      tokenUsers: 35,
    });
    // Too few turns with token counts, or too few users behind them (most of the turns came from a harness that sends none).
    expect(at("glm-5.3-flash").perTurn).toBeUndefined();
    expect(at("gemini-4-hydrogen").perTurn).toBeUndefined();
    // The fixture predates the token columns.
    expect(rows.some((r) => (r.details as { perTurn?: unknown }).perTurn)).toBe(false);
  });
  it("skips provider-prefixed, fast-mode and versionless ids instead of folding them into the plain model", () => {
    expect(rows.some((r) => /us\.anthropic|-fast$|^opus$/.test(r.modelLabel))).toBe(false);
    expect(of("glm-5.3").length).toBeGreaterThan(0);
    expect(rows.filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok).map((r) => r.modelLabel)).toEqual([]);
  });
});
