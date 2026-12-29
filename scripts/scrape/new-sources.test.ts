import { describe, expect, it } from "vitest";
import { parseEci } from "./sources/epoch-eci";
import { metrLabel, parseMetr } from "./sources/metr";
import { parseEpochTasks } from "./sources/epoch-tasks";
import { buildBenchmarkHeaven } from "./sources/benchmarkheaven";
import { parseArenaDataset } from "./sources/arena";
import { buildBoggs, statedEffort } from "./sources/boggs";
import { applyOpenWeights, familyOpenWeights } from "../../src/data/open-weights";
import type { Snapshot } from "../../src/data/types";

describe("Epoch Capabilities Index", () => {
  const csv = `Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group,model_versions
Claude Opus 5.5,Claude Opus 5.5,166.82,163.54,170.99,2026-09-22,Anthropic,United States of America,API access,Closed weights,
Kimi K3,Kimi K3,150.1,148,152,2026-08-01,Moonshot,China,Open weights (unrestricted),Open weights,
Mystery,Mystery,140,,,2026-01-01,Someone,,Limited access,Other,`;
  it("reads scores, intervals and the open-weights group", () => {
    const r = parseEci(csv);
    expect(r.rows.map((x) => [x.modelLabel, x.value])).toEqual([
      ["Claude Opus 5.5", 166.82],
      ["Kimi K3", 150.1],
      ["Mystery", 140],
    ]);
    expect(r.rows[0].ci).toEqual([163.54, 170.99]);
    expect(r.rows[2].ci).toBeUndefined();
    expect(r.benchmarks[0].effortBasis).toBe("best-measured");
    expect(r.modelFlags).toEqual([
      { modelLabel: "Claude Opus 5.5", labHint: "Anthropic", openWeights: false },
      { modelLabel: "Kimi K3", labHint: "Moonshot", openWeights: true },
    ]);
  });
});

describe("METR time horizon", () => {
  const yaml = `benchmark_name: METR-Horizon-v1.1
doubling_time_in_days: # excludes points
  all_time_stitched:
    point_estimate: 187.778
results:
  claude_3_7_sonnet_inspect:
    benchmark_name: METR-Horizon-v1.1
    metrics:
      average_score:
        estimate: 0.55
      is_sota: true
      p50_horizon_length:
        ci_high: 104.2
        ci_low: 30.1
        estimate: 55.5
    release_date: 2025-02-24
    scaffolds:
    - metr_agents/react
  gpt_6_astra_inspect:
    metrics:
      p50_horizon_length:
        estimate: 600
    release_date: 2026-09-03
other_key:
  x: 1
`;
  it("flattens each model block and stops at the next top-level key", () => {
    const r = parseMetr(yaml);
    expect(r.rows.map((x) => [x.modelLabel, x.value, x.releaseDateHint])).toEqual([
      ["claude 3.7 sonnet", 55.5, "2025-02-24"],
      ["gpt 6 astra", 600, "2026-09-03"],
    ]);
    expect(r.rows[0].ci).toEqual([30.1, 104.2]);
  });
  it("turns an alias into a label", () => {
    expect(metrLabel("claude_mythos_preview_early_inspect")).toBe("claude mythos preview");
  });
});

describe("Epoch benchmark tasks", () => {
  const header =
    "id_runs,task,model,Best score (across scorers),started_at,Status,Display name,Organization,Version release date,stderr,comments";
  const csv = [
    header,
    "1,Chess Puzzles,gpt-6_high,0.5,2026-09-01,Success,GPT-6,OpenAI,2026-09-03,0.02,",
    "2,Chess Puzzles,gpt-6_high,0.6,2026-09-10,Success,GPT-6,OpenAI,2026-09-03,0.02,",
    "3,Chess Puzzles,gpt-6_low,0.3,2026-09-10,Failure,GPT-6,OpenAI,2026-09-03,,",
    "4,Brand New Task,gpt-6_high,0.9,2026-09-10,Success,GPT-6,OpenAI,,,",
  ].join("\n");
  it("keeps the latest successful run per model and effort", () => {
    const r = parseEpochTasks(csv);
    expect(r.benchmarks.map((b) => b.id)).toEqual(["epoch-chess-puzzles"]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ value: 60, effort: "high", modelLabel: "GPT-6" });
  });
});

describe("Benchmark Heaven", () => {
  const reg = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    name: id,
    version_status: "published",
    category: "Coding",
    one_sentence_description: "Does a thing.",
    maintainer: "Some Lab",
    primary_url: `https://lab.example/${id}`,
    scoring: { unit: "fraction", range: [0, 1] as [number, number], higher_better: true },
    ...over,
  });
  const obs = (benchmark_id: string, name: string, value: number, basis = "measured") => ({
    benchmark_id,
    value,
    unit: "fraction",
    basis,
    subject: { name, model_id: name },
    source: { url: "https://benchmarkheaven.com/x" },
  });
  const many = (id: string, n: number, basis = "measured") =>
    Array.from({ length: n }, (_, i) => obs(id, `m${i}`, 0.1 + i / 100, basis));
  const data = {
    benchmark_results: {
      observations: [
        ...many("good::1", 6),
        ...many("aa-thing::snapshot-2026-09-10", 6),
        ...many("few::1", 3),
        ...many("vendor::1", 6, "self_reported"),
        ...many("board::1", 9, "self_reported"),
        ...many("snap::snapshot-2026-09-10", 5),
        ...many("snap::snapshot-2026-10-01", 6),
        ...many("cost::1", 6),
      ],
    },
    models: [
      { family_name: "Kimi K3", org: "Moonshot", open_weights: true },
      { family_name: "Unknown", open_weights: null },
    ],
  };
  const registry = [
    reg("good::1"),
    reg("aa-thing::snapshot-2026-09-10"),
    reg("few::1"),
    reg("vendor::1"),
    reg("board::1"),
    reg("snap::snapshot-2026-09-10"),
    reg("snap::snapshot-2026-10-01"),
    reg("cost::1", { category: "Efficiency" }),
  ];
  const r = buildBenchmarkHeaven(registry as never, data as never);
  it("keeps PingPong base releases separate from fine-tunes with an abbreviated name", () => {
    const id = "pingpong-english::2";
    const labels = [
      "gpt_45_preview",
      "llama31_405b_it",
      "llama31_70b_it",
      "llama31_8b_it",
      "llama31_nemotron_70b",
      "qwen25_72b_it",
    ];
    const all = [
      ...labels,
      "eva_qwen25_14b",
      "llama31_70b_arliai_rpmax_v1_1",
      "mistral_nemo_gutenberg_12b_v2",
      "gemma2_27b_dippy",
    ];
    const rows = buildBenchmarkHeaven([reg(id)], {
      benchmark_results: { observations: all.map((name) => obs(id, name, 0.5)) },
    }).rows;
    expect(rows.map((r) => r.modelLabel)).toEqual(labels);
  });
  it("reads independent boards, converts fractions to percent and links the maintainer", () => {
    const good = r.benchmarks.find((b) => b.id === "bh-good-1")!;
    expect(good).toMatchObject({
      unit: "percent",
      category: "coding",
      url: "https://lab.example/good::1",
      defaultWeight: 0,
    });
    expect(r.rows.find((x) => x.benchmarkId === "bh-good-1" && x.modelLabel === "m0")!.value).toBeCloseTo(10);
    expect(r.rows.find((x) => x.benchmarkId === "bh-good-1")!.sourceUrl).toBe("https://lab.example/good::1");
  });
  it("skips what Priors reads itself, thin boards, cost, and a lone vendor's claims", () => {
    const ids = r.benchmarks.map((b) => b.id);
    expect(ids).not.toContain("bh-aa-thing");
    expect(ids).not.toContain("bh-few-1");
    expect(ids).not.toContain("bh-vendor-1");
    expect(ids).not.toContain("bh-cost-1");
    expect(ids).toContain("bh-board-1");
  });
  it("gives a re-collected leaderboard one stable id, from its newest snapshot", () => {
    expect(r.benchmarks.filter((b) => b.id === "bh-snap")).toHaveLength(1);
    expect(r.rows.filter((x) => x.benchmarkId === "bh-snap")).toHaveLength(6);
  });
  it("passes on the weight flags that exist", () => {
    expect(r.modelFlags).toEqual([{ modelLabel: "Kimi K3", labHint: "Moonshot", openWeights: true }]);
  });
});

describe("open weights", () => {
  const model = (id: string) => ({ id, name: id, labId: "x", kind: "llm" as const, reasoning: false, aliases: [] });
  const snap = (over: Partial<Snapshot>) => ({ models: [], variants: [], ...over }) as unknown as Snapshot;
  it("prefers AA's flag, then other sources, then family rules, else leaves it unknown", () => {
    const s = snap({
      models: [
        model("aa-says-open"),
        model("glm-9"),
        model("claude-9"),
        model("zz-unknown"),
        model("qwen-9-plus"),
        model("signalled"),
      ],
      variants: [
        {
          id: "aa-says-open@max",
          modelId: "aa-says-open",
          effort: "max",
          sourceModel: {
            id: "1",
            slug: "a",
            name: "A",
            url: "u",
            metadata: { isOpenWeights: true, parameters: 692, activeParams: 33 },
          },
        },
      ] as never,
    });
    const r = applyOpenWeights(s, new Map([["signalled", false]]));
    const by = Object.fromEntries(r.models.map((m) => [m.id, m]));
    expect(by["aa-says-open"]).toMatchObject({ openWeights: true, paramsB: 692, activeParamsB: 33 });
    expect(by["glm-9"].openWeights).toBe(true);
    expect(by["claude-9"].openWeights).toBe(false);
    expect(by["qwen-9-plus"].openWeights).toBe(false);
    expect(by["signalled"].openWeights).toBe(false);
    expect(by["zz-unknown"].openWeights).toBeUndefined();
    expect(r.unknown).toEqual(["zz-unknown"]);
  });
  it("trusts weights checked by hand over the sources' flags, which lag them", () => {
    const flagged = (id: string) =>
      ({
        models: [{ id, name: id, labId: "x", kind: "llm", reasoning: true, aliases: [] }],
        variants: [
          {
            id: `${id}@max`,
            modelId: id,
            effort: "max",
            sourceModel: { id, slug: id, name: id, url: "", metadata: { isOpenWeights: false } },
          },
        ],
        observations: [],
      }) as unknown as Snapshot;
    expect(applyOpenWeights(flagged("kimi-k3.1"), new Map()).models[0].openWeights).toBe(true);
    expect(applyOpenWeights(flagged("kimi-k3"), new Map()).models[0].openWeights).toBe(false);
  });
  it("treats hosted-only variants of open families as closed", () => {
    expect(familyOpenWeights("qwen-3.5-flash")).toBe(false);
    expect(familyOpenWeights("qwen-3.5-27b")).toBe(true);
  });
});

describe("Arena from the Hugging Face dataset", () => {
  const r = parseArenaDataset({
    "arena-agent": [
      {
        model_name: "Claude Opus 5.5 (Max)",
        organization: "anthropic",
        score: 0.17,
        score_ci_lower: 0.14,
        score_ci_upper: 0.2,
        session_count: 6796,
        rank: 1,
        leaderboard_publish_date: "2026-10-14",
      },
    ],
    "arena-text": [
      {
        model_name: "Gemini 4 Argon (High)",
        organization: "google",
        rating: 1523.9,
        rating_lower: 1515,
        rating_upper: 1532,
        vote_count: 4900,
        rank: 1,
        leaderboard_publish_date: "2026-10-15",
      },
      { model_name: "no rating", rating: Number.NaN },
    ],
    "arena-webdev": [{ model_name: "gpt-6-astra-max (codex-harness)", rating: 1780, rank: 2 }],
  });
  it("rebuilds the same benchmarks the site pages gave", () => {
    expect(r.benchmarks.map((b) => b.id).sort()).toEqual(["arena-agent", "arena-text", "arena-webdev"]);
    expect(r.benchmarks.find((b) => b.id === "arena-agent")).toMatchObject({ unit: "score", category: "agentic" });
    expect(r.benchmarks.find((b) => b.id === "arena-text")).toMatchObject({
      unit: "elo",
      url: "https://arena.ai/leaderboard/text",
    });
  });
  it("scales the agent score to percent, keeps intervals and splits a harness suffix", () => {
    const a = r.rows.find((x) => x.benchmarkId === "arena-agent")!;
    expect(a.value).toBeCloseTo(17);
    expect(a.ci![0]).toBeCloseTo(14);
    expect(a.ci![1]).toBeCloseTo(20);
    expect(a.modelLabel).toBe("Claude Opus 5.5 (Max)");
    expect(r.rows.find((x) => x.benchmarkId === "arena-webdev")).toMatchObject({
      modelLabel: "gpt-6-astra-max",
      harness: "codex-harness",
    });
    expect(r.rows.filter((x) => x.benchmarkId === "arena-text")).toHaveLength(1);
  });
});

describe("Arena categories and agent signals", () => {
  const board = (date: string) =>
    Array.from({ length: 8 }, (_, i) => ({
      model_name: `Model ${i}`,
      score: 0.1 - i * 0.01,
      rank: i + 1,
      leaderboard_publish_date: date,
    }));
  it("dates every board by when Arena published it, and marks a signal that stopped while the others went on", () => {
    const r = parseArenaDataset({
      "arena-agent": board("2026-11-02"),
      "arena-agent-praise": board("2026-11-02"),
      "arena-agent-bash-reliability": board("2026-11-02"),
      "arena-agent-bash-recovery": board("2026-10-08"),
    });
    const get = (id: string) => r.benchmarks.find((b) => b.id === id)!;
    expect(get("arena-agent").lastUpdated).toBe("2026-11-02");
    expect(get("arena-agent-praise")).toMatchObject({ lastUpdated: "2026-11-02", variantLabel: "Praise vs complaint" });
    expect(get("arena-agent-praise").stoppedPublishing).toBeUndefined();
    expect(get("arena-agent-bash-recovery")).toMatchObject({
      lastUpdated: "2026-10-08",
      stoppedPublishing: "2026-10-08",
      defaultWeight: 0,
      eligibleForDefault: false,
      variantLabel: "Shell recovery (ended Oct 8, 2026)",
    });
    expect(get("arena-agent-bash-recovery").description).toMatch(/stopped publishing this signal after Oct 8, 2026/);
  });
  it("doesn't call a signal stopped within the board's normal gap", () => {
    const r = parseArenaDataset({
      "arena-agent": board("2026-11-02"),
      "arena-agent-bash-recovery": board("2026-10-22"),
    });
    expect(r.benchmarks.find((b) => b.id === "arena-agent-bash-recovery")!.stoppedPublishing).toBeUndefined();
  });
  it("reads every agent signal as higher is better, tool hallucination included: Arena ranks its highest score first and the overall score adds it", () => {
    const signals = parseArenaDataset({
      "arena-agent-tool-hallucination": Array.from({ length: 8 }, (_, i) => ({
        model_name: i ? `Model ${i}` : "Careful",
        score: i < 7 ? 0.008 - i * 0.001 : -0.188,
        rank: i + 1,
        category: "overall",
      })),
    });
    expect(signals.benchmarks.find((b) => b.id === "arena-agent-tool-hallucination")).toMatchObject({
      higherIsBetter: true,
    });
    expect(signals.benchmarks.find((b) => b.id === "arena-agent-tool-hallucination")!.description).not.toContain(
      "lower is better",
    );
    expect(signals.rows.find((x) => x.value === Math.max(...signals.rows.map((y) => y.value)))).toMatchObject({
      modelLabel: "Careful",
      rank: 1,
    });
  });
  const many = (n: number, category: string, base = 1500) =>
    Array.from({ length: n }, (_, i) => ({
      model_name: `Model ${i}`,
      organization: "x",
      rating: base - i,
      rank: i + 1,
      category,
    }));
  const r = parseArenaDataset({
    "arena-text": [...many(10, "overall"), ...many(9, "coding", 1600), ...many(3, "math")],
    "arena-agent-success": Array.from({ length: 9 }, (_, i) => ({
      model_name: `Model ${i}`,
      score: 0.2 - i * 0.01,
      rank: i + 1,
      category: "overall",
    })),
  });
  it("keeps the overall board as the main benchmark and each full category as a variant of it", () => {
    expect(r.benchmarks.find((b) => b.id === "arena-text")?.variantOf).toBeUndefined();
    expect(r.benchmarks.find((b) => b.id === "arena-text-coding")).toMatchObject({
      variantOf: "arena-text",
      variantLabel: "Coding",
      defaultWeight: 0,
      eligibleForDefault: false,
    });
    expect(r.rows.filter((x) => x.benchmarkId === "arena-text")).toHaveLength(10);
    expect(r.rows.filter((x) => x.benchmarkId === "arena-text-coding")).toHaveLength(9);
  });
  it("skips a category too thin to rank", () => {
    expect(r.benchmarks.some((b) => b.id === "arena-text-math")).toBe(false);
  });
  it("takes every category the dataset publishes, named or not, so a filter Arena adds is not missed", () => {
    const at = (n: number, category: string, date: string) =>
      many(n, category).map((x) => ({ ...x, leaderboard_publish_date: date }));
    const got = parseArenaDataset({
      "arena-text": [
        ...at(10, "overall", "2026-11-09"),
        ...at(9, "industry_legal_and_government", "2026-11-09"),
        ...at(9, "spanish", "2026-11-09"),
        ...at(9, "brand_new_category", "2026-11-09"),
      ],
      "arena-webdev": [
        ...at(10, "overall", "2026-11-09"),
        ...at(10, "webdev", "2026-11-09"),
        ...at(9, "webdev-html", "2026-11-09"),
        ...at(9, "image_to_webdev", "2026-11-09"),
      ],
      // `creative_writing` stopped in January when `creative_writing_vision` replaced it; both would land on one id.
      "arena-vision": [
        ...at(10, "overall", "2026-11-09"),
        ...at(9, "creative_writing", "2026-01-09"),
        ...at(9, "creative_writing_vision", "2026-11-09"),
        ...at(9, "english", "2026-11-09"),
      ],
    });
    const variants = (of: string) =>
      got.benchmarks.filter((b) => b.variantOf === of).map((b) => [b.id, b.variantLabel]);
    expect(variants("arena-text")).toEqual([
      ["arena-text-industry-legal-and-government", "Industry: legal and government"],
      ["arena-text-spanish", "Spanish"],
      ["arena-text-brand-new-category", "Brand new category"],
    ]);
    expect(variants("arena-webdev")).toEqual([
      ["arena-webdev-html", "HTML"],
      ["arena-image-to-webdev", "Image to WebDev"],
    ]);
    expect(variants("arena-vision")).toEqual([
      ["arena-vision-creative-writing", "Creative writing"],
      ["arena-vision-english", "English"],
    ]);
    expect(got.rows.filter((x) => x.benchmarkId === "arena-vision-creative-writing")).toHaveLength(9);
    expect(got.rows.find((x) => x.benchmarkId === "arena-vision-creative-writing")!.note).toContain(
      "published 2026-11-09",
    );
  });
  it("reads an agent signal as percentage points, a variant of Agent Arena", () => {
    expect(r.benchmarks.find((b) => b.id === "arena-agent-success")).toMatchObject({
      variantOf: "arena-agent",
      unit: "score",
      higherIsBetter: true,
    });
    expect(r.rows.find((x) => x.benchmarkId === "arena-agent-success")!.value).toBeCloseTo(20);
  });
});

describe("boggs.tech dashboard", () => {
  const res = (benchmark_id: string, n: number, over: Record<string, unknown> = {}) =>
    Array.from({ length: n }, (_, i) => ({
      benchmark_id,
      model: `m${i}`,
      raw_score: 10 + i,
      reported_score: (10 + i) / 100,
      score_direction: "higher",
      metric: "accuracy",
      source_url: `https://x.example/${benchmark_id}`,
      ...over,
    }));
  const data = {
    benchmarks: [
      {
        id: "clockbench",
        name: "ClockBench",
        category: "vision",
        url: "https://clockbench.ai/",
        notes: "Reading analog clocks.",
      },
      { id: "mmlu-pro", name: "MMLU-Pro" },
      { id: "thin", name: "Thin" },
      { id: "elo-thing", name: "Elo Thing", category: "reasoning" },
      { id: "cheat", name: "Cheat", category: "safety" },
    ],
    results: [
      ...res("clockbench", 6),
      ...res("mmlu-pro", 6),
      ...res("thin", 3),
      ...res("elo-thing", 6, { raw_score: 1500, reported_score: 1500, metric: "Elo rating" }),
      ...res("cheat", 6, { score_direction: "lower", metric: "cheating rate", open_weights: false }),
    ],
  };
  const r = buildBoggs(data as never);
  it("reads uncovered boards with enough models and links each to its own site", () => {
    expect(r.benchmarks.map((b) => b.id).sort()).toEqual(["bg-cheat", "bg-clockbench", "bg-elo-thing"]);
    expect(r.benchmarks.find((b) => b.id === "bg-clockbench")).toMatchObject({
      url: "https://clockbench.ai/",
      unit: "percent",
      category: "vision",
      categories: ["vision"],
      defaultWeight: 0,
    });
  });
  it("keeps shares as percent, ratings in their own scale, and direction", () => {
    expect(r.rows.find((x) => x.benchmarkId === "bg-clockbench" && x.modelLabel === "m0")!.value).toBeCloseTo(10);
    expect(r.benchmarks.find((b) => b.id === "bg-elo-thing")).toMatchObject({ unit: "elo" });
    expect(r.rows.find((x) => x.benchmarkId === "bg-elo-thing")!.value).toBe(1500);
    expect(r.benchmarks.find((b) => b.id === "bg-cheat")!.higherIsBetter).toBe(false);
  });
  it("passes on open-weights flags", () => {
    expect(r.modelFlags![0]).toMatchObject({ openWeights: false });
  });
  it("takes each row's effort from the publisher's label, and marks rows that state none instead of guessing max", () => {
    // CritPt v2 lists every Fable 5.1 effort under the bare name; the effort is only in source_model.
    const efforts = ["high", "xhigh", "medium", "max", "low"];
    const crit = buildBoggs({
      benchmarks: [{ id: "critpt-v2", name: "CritPt v2" }],
      results: [
        ...efforts.map((e, i) => ({
          benchmark_id: "critpt-v2",
          model: "Claude Fable 5.1",
          source_model: `Claude Fable 5.1 (${e})`,
          raw_score: 0.7 - i / 100,
          reported_score: 0.7 - i / 100,
        })),
        ...res("critpt-v2", 5),
      ],
    } as never);
    const fable = crit.rows.filter((x) => x.modelLabel === "Claude Fable 5.1");
    expect(fable.map((x) => x.effort)).toEqual(efforts);
    expect(fable.every((x) => !x.effortUnstated)).toBe(true);
    expect(crit.rows.find((x) => x.modelLabel === "m0")).toMatchObject({ effort: undefined, effortUnstated: true });
    // Only effort words count: a release suffix in the parenthesis is not an effort; a reasoning field is.
    expect(
      statedEffort({ model: "DeepSeek V4.1 Flash", source_model: "DeepSeek V4.1 Flash (1017)" } as never),
    ).toBeUndefined();
    expect(statedEffort({ model: "GPT-6 Sol", reasoning_effort: "XHigh" } as never)).toBe("xhigh");
  });
});
