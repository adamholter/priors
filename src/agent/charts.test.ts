import { describe, expect, it } from "vitest";
import { loadSnapshot } from "../data/load";
import { computeIndex, defaultConfig, PAGE_VIEW } from "../engine";
import { encodeIndex } from "../lib/url";
import { DataView } from "./data";
import { makeChart, queryData } from "./charts";
import { chartFromLink } from "./link-chart";
import { resolveBenchmark, resolveLab, resolveVariant } from "./resolve";
import { runTool, type ToolContext } from "./tools";
import { toShares } from "./solver";
import { chartLink, decodeSpec, encodeSpec } from "../lib/answer-chart";
import { FINISHED_DAY } from "@/data/finished-day";

describe("assistant data tools on the real snapshot", async () => {
  const snapshot = (await loadSnapshot(FINISHED_DAY))!,
    config = defaultConfig(snapshot),
    view = new DataView(snapshot, config);
  const ctx = (): ToolContext => ({ snapshot, original: config, charts: [] });

  it("charts every value from the data, never from the model", () => {
    const r = makeChart(view, { type: "effort_delta", metric: "index" });
    expect(r.chart?.kind).toBe("bar");
    for (const item of r.chart!.kind === "bar" ? r.chart!.items : []) {
      const rows = view.pick([item.modelId], undefined, ["xhigh", "max"]).rows;
      const at = (e: string) =>
        view.value(
          { key: "index", name: "", unit: "", better: "higher" },
          rows.find((x) => x.variant.effort === e)!,
        )!;
      expect(item.value).toBeCloseTo(at("max") - at("xhigh"), 6);
    }
  });

  it("treats the empty optional fields some models send as unset", () => {
    const a = makeChart(view, {
      type: "bar",
      metric: "index",
      top: 0,
      models: [],
      labs: [],
      efforts: ["best"],
      x_metric: "",
    } as never);
    expect(a.chart?.kind === "bar" && a.chart.items.length).toBe(12);
    expect(
      (queryData(view, { metrics: ["speed"], efforts: ["best"], top: 10 }) as { rows: unknown[] }).rows.length,
    ).toBe(10);
  });

  it("only accepts real effort names, since they become chart labels", () => {
    const r = makeChart(view, {
      type: "effort_compare",
      metric: "index",
      efforts: ["xhigh", "<img src=x onerror=alert(1)>", "max"],
    });
    expect(r.chart?.kind === "grouped" && r.chart.series).toEqual(["xhigh", "max"]);
  });

  it("filters by lab, including product names", () => {
    expect(resolveLab(snapshot, "Claude")).toBe("anthropic");
    const r = makeChart(view, { type: "bar", metric: "index", labs: ["OpenAI"] });
    expect(r.chart?.kind === "bar" && r.chart.items.every((i) => i.labId === "openai")).toBe(true);
  });

  it("resolves partial names to the user's mix and best-ranked model", () => {
    expect(resolveBenchmark(snapshot, "DeepSWE", config.weights)).toBe("deepswe-1.1");
    expect(resolveVariant(snapshot, "Opus 5.5 extra high", view.bestRank)).toEqual({
      modelId: "claude-opus-5.5",
      variantId: "claude-opus-5.5@xhigh",
    });
  });

  it("pins an exact share and scales the rest into what's left", async () => {
    const c = ctx();
    await runTool(c, "propose", { weights: config.weights, pin: { "DeepSWE v1.1": 30 }, summary: "x" });
    expect(toShares(c.proposal!.weights)["deepswe-1.1"]).toBeCloseTo(0.3, 3);
    const alone = ctx();
    await runTool(alone, "propose", { weights: {}, pin: { "deepswe-1.1": 30 }, summary: "x" });
    expect(Object.keys(alone.proposal?.weights ?? {}).length).toBe(
      new Set([...Object.keys(config.weights), "deepswe-1.1"]).size,
    );
  });

  it("records highlights and theme changes for the client to apply", async () => {
    const c = ctx();
    await runTool(c, "highlight", { models: ["Opus 5.5 max", "Sonnet 5.5"], mode: "set" });
    expect(c.highlight).toEqual(["claude-opus-5.5@max", "claude-sonnet-5.5"]);
    expect(await runTool(c, "set_theme", { theme: "Midnight", mode: "light" })).toMatchObject({
      note: expect.stringContaining("only comes in dark"),
    });
    expect(c.theme).toEqual({ id: "midnight", mode: "light" });
  });

  it("draws exactly the model and effort pairs asked for, in any mix of efforts", () => {
    const r = makeChart(view, { type: "bar", metric: "index", variants: ["GPT-6.2 Sol max", "Opus 5.5 low"] });
    expect(r.chart?.kind === "bar" && r.chart.items.map((i) => i.label).sort()).toEqual([
      "GPT-6.2 Sol max",
      "Opus 5.5 low",
    ]);
    const missing = makeChart(view, {
      type: "bar",
      metric: "index",
      variants: ["Opus 5.5 low", "Nonexistent Model 9 max"],
    });
    expect(missing.chart?.kind === "bar" && missing.chart.items.length).toBe(1);
    // Each pair asked for is drawn, or named as missing when it lacks a value; never dropped silently.
    const asked = ["Opus 5.5 max", "Opus 5.5 low", "GPT-6.2 Sol max"];
    const sc = makeChart(view, { type: "scatter", metric: "index", x_metric: "cost", variants: asked });
    const drawn = sc.chart?.kind === "scatter" ? sc.chart.points.map((q) => q.label) : [];
    expect(drawn.length).toBeGreaterThanOrEqual(2);
    expect([...drawn, ...(sc.missing ?? []).map((m) => m.replace(/ \(no .*\)$/, ""))].sort()).toEqual(
      [...asked].sort(),
    );
  });

  it("carries a chart's recipe in a link that redraws the same chart", async () => {
    const c = ctx();
    await runTool(c, "make_chart", {
      type: "bar",
      metric: "index",
      variants: ["GPT-6.2 Sol max", "Opus 5.5 low"],
      title: "Sol max vs Opus low",
      injected: "x",
    });
    const spec = c.charts[0].spec!;
    expect(spec).toEqual({
      type: "bar",
      metric: "index",
      variants: ["GPT-6.2 Sol max", "Opus 5.5 low"],
      title: "Sol max vs Opus low",
    });
    expect(decodeSpec(encodeSpec(spec))).toEqual(spec);
    expect(chartLink("https://x.test", { spec, index: "a|b:1" })).toMatch(
      /^https:\/\/x\.test\/\?i=a%7Cb:1&chart=[\w-]+$/,
    );
    expect(JSON.stringify(makeChart(view, spec as never).chart)).toBe(
      JSON.stringify({ ...c.charts[0], spec: undefined }),
    );
  });

  it("keeps a chart's recipe within what its link accepts", async () => {
    const c = ctx();
    await runTool(c, "make_chart", { type: "bar", metric: "index", top: 50, title: "Long title ".repeat(13) });
    expect(await chartFromLink(encodeIndex(config), encodeSpec(c.charts[0].spec!), FINISHED_DAY)).toHaveProperty(
      "chart",
    );
  });

  it("reports only the models a chart draws", () => {
    const r = makeChart(view, {
      type: "effort_lines",
      metric: "index",
      labs: ["OpenAI", "Anthropic", "Google"],
      top: 30,
    });
    expect((r.shown as { model: string }[]).map((x) => x.model)).toEqual(
      r.chart?.kind === "lines" && r.chart.lines.map((l) => l.label),
    );
  });

  it("keeps two benchmarks with one short name apart", () => {
    const t = queryData(view, { metrics: ["aa-gpqa-diamond", "epoch-gpqa-diamond"], top: 4 }) as {
      metrics: { name: string }[];
      rows: Record<string, unknown>[];
    };
    expect(t.metrics.map((m) => m.name)).toEqual([
      "GPQA Diamond (aa-gpqa-diamond)",
      "GPQA Diamond (epoch-gpqa-diamond)",
    ]);
    expect(t.metrics.every((m) => m.name in t.rows[0])).toBe(true);
  });

  it("names an unknown lab or effort rather than answering without it", () => {
    expect(
      (queryData(view, { metrics: ["index"], labs: ["OpenAI", "Foolab"], top: 3 }) as { note: string }).note,
    ).toContain("Foolab");
    expect(makeChart(view, { type: "effort_delta", metric: "index", from_effort: "turbo" }).error).toContain("turbo");
    expect(
      makeChart(view, { type: "effort_delta", metric: "index", from_effort: "extra-high" }).chart?.title,
    ).toContain("max minus xhigh");
  });

  it("means the best-ranked model by a family name in every tool", async () => {
    const best = [...view.bestRank.keys()]
      .map((id) => snapshot.models.find((m) => m.id === id)!)
      .find((m) => m.name.includes("Opus"))!;
    expect(await runTool(ctx(), "explain_model", { model: "Opus" })).toEqual(
      await runTool(ctx(), "explain_model", { model: best.id }),
    );
    expect(await runTool(ctx(), "find_benchmarks", { model: "Opus", direction: "weak" })).toEqual(
      await runTool(ctx(), "find_benchmarks", { model: best.id, direction: "weak" }),
    );
    expect(
      await runTool(ctx(), "solve_edit", { moves: [{ model: "Opus", below: best.id, above: "Nonsense" }] }),
    ).toEqual({ error: "Unknown model: Nonsense" });
  });

  it("gives a benchmark pinned at 100% the whole mix", async () => {
    const c = ctx();
    await runTool(c, "propose", { weights: {}, pin: { "deepswe-1.1": 100 }, summary: "x", fresh: true });
    expect(Object.keys(c.proposal!.weights)).toEqual(["deepswe-1.1"]);
  });

  it("keeps older versions hidden when it hides a lab", async () => {
    const c = ctx(),
      older = computeIndex(snapshot, { ...config, variants: "all" }, PAGE_VIEW).autoHidden;
    expect(older.length).toBeGreaterThan(0);
    await runTool(c, "set_models", { mode: "hide", labs: ["google"] });
    expect(c.visibility?.excludeModels).toEqual(expect.arrayContaining(older));
  });

  it("filters to open or closed weights", () => {
    if (!snapshot.models.some((m) => m.openWeights !== undefined)) return; // a snapshot from before the flag existed
    const flag = new Map(snapshot.models.map((m) => [m.id, m.openWeights]));
    for (const w of ["open", "closed"] as const) {
      const r = makeChart(view, { type: "bar", metric: "index", weights: w, top: 8 });
      const items = r.chart?.kind === "bar" ? r.chart.items : [];
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((i) => flag.get(i.modelId) === (w === "open"))).toBe(true);
    }
    const t = queryData(view, { metrics: ["index"], weights: "open", top: 5 }) as { rows: { weights: string }[] };
    expect(t.rows.every((x) => x.weights === "open")).toBe(true);
  });
});
