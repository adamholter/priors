import { describe, expect, it } from "vitest";
import { CAMBRIDGE_UNION_ID, parseCambridgeUnion } from "./sources/cambridge-union";

const rating = (model: string, name: string, family: string, q: number, extra: Record<string, unknown> = {}) => ({
  model,
  name,
  family,
  quality_rating: q,
  quality_lo: q - 20,
  quality_hi: q + 20,
  debates: 224,
  won: 100,
  lost: 124,
  win_rate: 0.45,
  shift_rating: 1,
  ...extra,
});
const results = (ratings: unknown[]) => JSON.stringify({ ratings });
const meta = JSON.stringify({
  models: [
    { slug: "fable-5.2", reasoning: "low", role: "debater" },
    { slug: "muse-wonder", reasoning: "minimal", role: "debater" },
    { slug: "kimi-k3.1-pro", reasoning: "none", role: "debater" },
    { slug: "glm-5.3", reasoning: "low" },
    { slug: "grok-4.7", reasoning: "low" },
  ],
});

describe("Cambridge Union Benchmark", () => {
  it("reads the debating-quality Elo with its interval, the reasoning setting each model debated at, and the win record", () => {
    const rows = parseCambridgeUnion(
      results([
        rating("fable-5.2", "Claude Fable 5.2", "anthropic", 1812.5, { won: 209, lost: 14 }),
        rating("muse-wonder", "Muse Wonder", "meta", 1406),
        rating("kimi-k3.1-pro", "Kimi K3.1 Pro", "moonshot", 1380),
        rating("glm-5.3", "GLM 5.3", "zhipu", 1335),
        rating("grok-4.7", "Grok 4.7", "xai", 1503),
        rating("new-one", "New One", "other", 1300),
      ]),
      meta,
    );
    expect(rows).toHaveLength(6);
    expect(rows[0]).toMatchObject({
      benchmarkId: CAMBRIDGE_UNION_ID,
      modelLabel: "Claude Fable 5.2",
      effort: "low",
      value: 1812.5,
      ci: [1792.5, 1832.5],
      labHint: "Anthropic",
      note: "won 209 of 224 debates",
    });
    expect(rows[0].details).toMatchObject({ won: 209, lost: 14, debates: 224 });
    expect(rows.find((r) => r.modelLabel === "Muse Wonder")?.effort).toBe("minimal");
    // A debater the meta file does not list has no stated effort.
    expect(rows.find((r) => r.modelLabel === "New One")).toMatchObject({ effort: undefined, effortUnstated: true });
  });

  it("refuses a file without ratings or with too few of them", () => {
    expect(() => parseCambridgeUnion("{}", meta)).toThrow(/no ratings/);
    expect(() =>
      parseCambridgeUnion(results([rating("fable-5.2", "Claude Fable 5.2", "anthropic", 1800)]), meta),
    ).toThrow(/only 1/);
  });
});
