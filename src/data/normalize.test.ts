import { describe, expect, it } from "vitest";
import { normalizeLabel } from "./normalize";

const cases: [string, string, string | undefined][] = [
  ["Opus 4.8 Adaptive Reasoning Max Effort", "claude-opus-4.8", "max"],
  ["Opus 4.8 Max", "claude-opus-4.8", "max"],
  ["Opus 4.8 Thinking Max Effort", "claude-opus-4.8", "max"],
  ["claude-opus-4.8 [xhigh]", "claude-opus-4.8", "xhigh"],
  ["Claude Opus 4.8", "claude-opus-4.8", undefined],
  ["anthropic/claude-sonnet-4.6", "claude-sonnet-4.6", undefined],
  ["gpt-5.5 (high)", "gpt-5.5", "high"],
  ["GPT-5.5 xhigh", "gpt-5.5", "xhigh"],
  ["GPT-5.4 mini [xhigh]", "gpt-5.4-mini", "xhigh"],
  ["Gemini 3.5 Flash (medium)", "gemini-3.5-flash", "medium"],
  ["Gemini 4 Carbon (High)", "gemini-4-carbon", "high"],
  ["google/gemini-4-carbon", "gemini-4-carbon", undefined],
  ["Gemini 4 Hydrogen (xhigh)", "gemini-4-hydrogen", "xhigh"],
  ["google/gemini-4-hydrogen", "gemini-4-hydrogen", undefined],
  ["Gemini 4 Argon (High)", "gemini-4", "high"],
  ["Gemini Neon", "gemini-4-neon", undefined],
  ["x-ai/grok-4.20-multi-agent-beta", "grok-4.20-multi-agent", undefined],
  ["Grok 4.20 Beta 1", "grok-4.20", undefined],
  ["z-ai/glm-5-turbo", "glm-5-turbo", undefined],
  ["GLM-4-Plus (0111)", "glm-4-plus", undefined],
  ["GPT-5.3-Codex-Spark", "gpt-5.3-codex-spark", undefined],
  ["GPT-4 Turbo (2024-04-09)", "gpt-4-turbo", undefined],
  ["DeepSeek-V4-Flash-Vision-Exp", "deepseek-v4-flash-vision", undefined],
  ["qwen3-coder-plus", "qwen-3-coder-plus", undefined],
  ["Kimi K2 Thinking Turbo", "kimi-k2-thinking", undefined],
  ["Kimi K2.5 (Thinking)", "kimi-k2.5", undefined],
  ["gemini_2_5_pro_exp_03_25", "gemini-2.5-pro", undefined],
  ["Gemini Carbon (high)", "gemini-4-carbon", "high"],
  ["Gemini Argon", "gemini-4", undefined],
  ["Claude Mythos 5.2", "claude-mythos-5.2", undefined],
  ["claude-mythos-5-2 (max)", "claude-mythos-5.2", "max"],
  ["Claude Mythos Preview", "claude-mythos-preview", undefined],
  ["DeepSeek 4.1 Flash 1017", "deepseek-v4.1-flash-1017", undefined],
  ["DeepSeek V4.1 Flash 1017", "deepseek-v4.1-flash-1017", undefined],
  ["Muse Spark Open", "aa-muse-spark-open", undefined],
  ["Gemini 3.1 Pro Preview", "gemini-3.1-pro", undefined],
  ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", undefined],
  ["kimi-k2.7-code", "kimi-k2.7-code", undefined],
  ["Kimi K2.6", "kimi-k2.6", undefined],
  ["deepseek-v4-pro", "deepseek-v4-pro", undefined],
  ["DeepSeek V4 Pro (Reasoning)", "deepseek-v4-pro", undefined],
  ["qwen3.7-max", "qwen-3.7-max", undefined],
  ["Qwen 3.7 Max", "qwen-3.7-max", undefined],
  ["glm-5.1", "glm-5.1", undefined],
  ["minimax-m3", "minimax-m3", undefined],
  ["mimo-v2.5-pro", "mimo-v2.5-pro", undefined],
  ["grok-build-0.1", "grok-build-0.1", undefined],
  ["Grok 5 (Thinking)", "grok-5", undefined],
  ["claude-fable-5 [max]", "claude-fable-5", "max"],
  ["GPT-5.6 Sol (max)", "gpt-5.6-sol", "max"],
  ["claude-opus-4-6-high", "claude-opus-4.6", "high"],
  ["Muse Spark 1.2", "muse-spark-1.2", undefined],
  ["Inkling Small", "inkling-small", undefined],
  // Deep Think once fell on plain Gemini 3 and made a false ARC-AGI-2 frontier step.
  ["Gemini 3 Deep Think (2/26)", "gemini-3-deep-think", undefined],
  ["Gemini 3 Deep Think (Preview)", "gemini-3-deep-think-preview", undefined],
  ["gemini-3-deep-think-preview", "gemini-3-deep-think-preview", undefined],
  ["Muse Wonder (High)", "aa-muse-wonder", "high"],
  ["Muse Wonder (Max)", "aa-muse-wonder", "max"],
  ["Muse Wonder Full (Max)", "aa-muse-wonder-full", "max"],
  ["Muse-Wonder", "aa-muse-wonder", undefined],
  // AA's "Muse Ember (Xhigh)" was its own model beside "Muse Ember (Max)", so the cost chart labeled Muse Ember twice.
  ["Muse Ember (Max)", "aa-muse-ember", "max"],
  ["Muse Ember (Xhigh)", "aa-muse-ember", "xhigh"],
  ["muse-ember-1.0", "aa-muse-ember", undefined],
  // o1-preview's rows once sat on o1 and moved o1's release date to Sept 2024.
  ["o1-preview", "o1-preview", undefined],
  ["openai/o1-preview-2024-09-12", "o1-preview", undefined],
  ["o1-2024-12-17 (high)", "o1", "high"],
  // A full DeepSeek date names a checkpoint; the launch checkpoint keeps the bare id. These once all fell on the bare model, or read "2026" as a revision.
  ["DeepSeek-V4.1-Flash-20261017 (Max)", "deepseek-v4.1-flash-1017", "max"],
  ["DeepSeek-V4.1-Flash-20260910 (Max)", "deepseek-v4.1-flash", "max"],
  ["deepseek-v4.1-flash-2026-09-10-high", "deepseek-v4.1-flash", "high"],
  ["deepseek-v4-pro (high, 20260813)", "deepseek-v4-pro-0813", undefined],
  ["DeepSeek V4.1 Flash 1017 (Max)", "deepseek-v4.1-flash-1017", "max"],
  // A thinking budget is a setting, not a version ("claude-sonnet-1024").
  ["claude-3-7-sonnet_thinking_1024", "claude-sonnet-3.7", undefined],
  // Inkling 2 Small is a new 594B model, not the original 975B Inkling: it was filed under "inkling" until the rule read the generation.
  ["Inkling 2 Small", "inkling-2-small", undefined],
  ["thinkingmachines/inkling-2-small", "inkling-2-small", undefined],
  ["Inkling 2 Small (xhigh)", "inkling-2-small", "xhigh"],
  ["Inkling 2 Mini", "inkling-2-mini", undefined],
  ["Thinking Machines: Inkling 2 Mini", "inkling-2-mini", undefined],
  ["Ergo 1.0", "aa-amazon-ergo", undefined],
  ["Amazon Ergo", "aa-amazon-ergo", undefined],
  ["Inkling (high reasoning)", "inkling", "high"],
  // Vals drops Meta's brand: its "Wonder Full" landed on an orphan model instead of Muse Wonder Full.
  ["Wonder Full", "aa-muse-wonder-full", undefined],
  ["Wonder", "aa-muse-wonder", undefined],
  ["gpt-oss-120b", "gpt-oss-120b", undefined],
  ["gpt-5.6-luna", "gpt-5.6-luna", undefined],
  ["GPT-4o mini", "gpt-4o-mini", undefined],
  ["gpt-oss-120b (high)", "gpt-oss-120b", "high"],
];

describe("normalizeLabel", () => {
  it.each(["Grok 4.5 (High)", "x-ai/grok-4.5-high", "grok-4-5 [high]", "SpaceXAI: Grok 4.5 High"])("preserves the release number while merging equivalent label forms: %s", label => {
    expect(normalizeLabel(label)).toMatchObject({ modelId: "grok-4.5", effort: "high" });
    expect(normalizeLabel(label.replace(/4([.-])5/, "4$16"))).toMatchObject({ modelId: "grok-4.6", effort: "high" });
  });
  it("keeps Epoch's no-reasoning, sized models, Instant and dated releases distinct", () => {
    expect(normalizeLabel("GPT-6 Astra (none)")).toMatchObject({ effort: "none" });
    expect(normalizeLabel("GPT-6 Astra (low)")).toMatchObject({ effort: "low" });
    expect(normalizeLabel("GPT-5 (minimal)")).toMatchObject({ effort: "minimal" });
    expect(normalizeLabel("Qwen3.6 35B-A3B")).toMatchObject({ modelId: "qwen-3.6-35b-a3b" });
    expect(normalizeLabel("Qwen3.6 27B")).toMatchObject({ modelId: "qwen-3.6-27b" });
    expect(normalizeLabel("Step 5 Preview")).toMatchObject({ modelId: "aa-step-5", modelName: "Step 5 Preview", labId: "stepfun" });
    expect(normalizeLabel("Qwen3 VL 235B A22B (Reasoning)")).toMatchObject({ modelId: "qwen-3-vl-235b-a22b", modelName: "Qwen 3 VL 235B-A22B" });
    expect(normalizeLabel("Qwen3 Omni 30B A3B Instruct")).toMatchObject({ modelId: "qwen-3-omni-30b-a3b" });
    expect(normalizeLabel("Qwen3 Next 80B A3B (Reasoning)")).toMatchObject({ modelId: "qwen-3-next-80b-a3b", modelName: "Qwen 3 Next 80B-A3B" });
    expect(normalizeLabel("Qwen3 Coder Next")).toMatchObject({ modelId: "qwen-3-coder-next", modelName: "Qwen 3 Coder Next" });
    expect(normalizeLabel("Qwen3 Coder 480B A35B Instruct")).toMatchObject({ modelId: "qwen-3-coder" });
    expect(normalizeLabel("DeepSeek R1 Distill Llama 70B")).toMatchObject({ modelId: "deepseek-r1-distill-llama-70b", modelName: "DeepSeek R1 Distill Llama 70B" });
    expect(normalizeLabel("DeepSeek R1 0528 Qwen3 8B")).toMatchObject({ modelId: "deepseek-r1-0528-distill-qwen-3-8b" });
    expect(normalizeLabel("DeepSeek R1 0528 (May '25)")).toMatchObject({ modelId: "deepseek-r1" });
    expect(normalizeLabel("GPT-5.5 Instant")).toMatchObject({ modelId: "gpt-5.5-instant" });
    expect(normalizeLabel("DeepSeek V4 Pro 0813")).toMatchObject({ modelId: "deepseek-v4-pro-0813" });
    expect(normalizeLabel("DeepSeek V4 Pro")).toMatchObject({ modelId: "deepseek-v4-pro" });
  });
  it("normalizes exact VALS catalog labels for current frontier models", () => {
    expect(normalizeLabel("Gemma 4 31B IT")).toMatchObject({ modelId: "gemma-4-31b-it", labId: "google" });
    expect(normalizeLabel("Ling 3.0 Flash")).toMatchObject({ modelId: "aa-ling-3-0-flash", labId: "ant-group" });
    expect(normalizeLabel("Ling 3.0 Flash Fin")).toMatchObject({ modelId: "aa-ling-3-0-flash-fin", labId: "ant-group" });
    expect(normalizeLabel("LingSante 3.1 Flash")).toMatchObject({ modelId: "aa-lingsante-3-1-flash", labId: "ant-group" });
    expect(normalizeLabel("Hunyuan 4 Flash")).toMatchObject({ modelId: "hy-4-flash", labId: "tencent" });
    expect(normalizeLabel("Nemotron 3 Ultra")).toMatchObject({ modelId: "aa-nvidia-nemotron-3-ultra-550b-a55b", labId: "nvidia" });
    expect(normalizeLabel("Nemotron 3.5 Lightning")).toMatchObject({ modelId: "aa-nemotron-3-5-lightning", labId: "nvidia" });
    expect(normalizeLabel("Mercury 2.5")).toMatchObject({ modelId: "mercury-2.5", labId: "inception" });
    expect(normalizeLabel("Laguna M.1")).toMatchObject({ modelId: "laguna-m-1", labId: "poolside" });
    expect(normalizeLabel("Laguna XS.2")).toMatchObject({ modelId: "laguna-xs-2", labId: "poolside" });
  });
  it("preserves a separate effort on Max and Medium model tiers", () => {
    expect(normalizeLabel("Qwen 3.7 Max", "high")).toMatchObject({ modelId: "qwen-3.7-max", effort: "high" });
    expect(normalizeLabel("Qwen 3.7 Max (low)")).toMatchObject({ modelId: "qwen-3.7-max", effort: "low" });
    expect(normalizeLabel("Mistral Medium 3.5", "high")).toMatchObject({ modelId: "mistral-medium-3.5", effort: "high" });
  });
  for (const [label, id, effort] of cases) {
    it(label, () => {
      const r = normalizeLabel(label);
      expect(r.ok, `unknown: ${label} -> ${r.cleaned}`).toBe(true);
      if (r.ok) {
        expect(r.modelId).toBe(id);
        expect(r.effort).toBe(effort);
      }
    });
  }
  it("maps MineBench's legacy Anthropic ordering and Gemini x.0 labels", () => {
    expect(normalizeLabel("Claude 4.8 Opus")).toMatchObject({ modelId: "claude-opus-4.8" });
    expect(normalizeLabel("Claude 4.7 Opus")).toMatchObject({ modelId: "claude-opus-4.7" });
    expect(normalizeLabel("Claude 4.6 Sonnet")).toMatchObject({ modelId: "claude-sonnet-4.6" });
    expect(normalizeLabel("Claude 4.5 Opus")).toMatchObject({ modelId: "claude-opus-4.5" });
    expect(normalizeLabel("Gemini 3.0 Pro")).toMatchObject({ modelId: "gemini-3-pro" });
    expect(normalizeLabel("Gemini 3.0 Flash")).toMatchObject({ modelId: "gemini-3-flash" });
    expect(normalizeLabel("GPT 6 Astra Pro")).toMatchObject({ modelId: "gpt-6-astra-pro" });
  });
  it("keeps Hy4 preview and final Hy4 apart, however a board writes them", () => {
    for (const label of ["Hy4 preview", "tencent/hy4-preview", "Tencent: Hy4 preview", "Hy Hy4 preview", "hy4-preview"]) expect(normalizeLabel(label)).toMatchObject({ ok: true, modelId: "hy-4-preview", modelName: "Hy4 preview", labId: "tencent" });
    expect(normalizeLabel("Hy4 preview (high reasoning)")).toMatchObject({ modelId: "hy-4-preview", effort: "high" });
    for (const label of ["Hy4", "tencent/hy4", "Tencent: Hy4"]) expect(normalizeLabel(label)).toMatchObject({ ok: true, modelId: "hy-4", modelName: "Hy4" });
  });
  it("distinct models are not merged", () => {
    const a = normalizeLabel("GPT-5.5"), b = normalizeLabel("GPT-5.5 mini"), c = normalizeLabel("GPT-5.4"), d = normalizeLabel("GPT-5.6 Sol"), e = normalizeLabel("GPT-5.6 Terra");
    expect(new Set([a, b, c, d, e].map((x) => (x.ok ? x.modelId : "?"))).size).toBe(5);
  });
  it("recognizes exact VALS catalog labels and keeps their canonical identities", () => {
    const cases: [string, string][] = [
      ["Ling 3.0 Flash", "aa-ling-3-0-flash"],
      ["Ling 3.0 Flash Fin", "aa-ling-3-0-flash-fin"],
      ["Nemotron 3 Ultra", "aa-nvidia-nemotron-3-ultra-550b-a55b"],
      ["Nemotron 3.5 Lightning", "aa-nemotron-3-5-lightning"],
      ["Mercury 2.5", "mercury-2.5"],
      ["Laguna M.1", "laguna-m-1"],
      ["Laguna XS.2", "laguna-xs-2"],
      ["Muse Spark", "aa-muse-spark"],
      ["Claude 3.7 Sonnet (Nonthinking)", "claude-sonnet-3.7"],
      ["Claude 3.5 Haiku Latest", "claude-haiku-3.5"],
      ["Command A", "aa-command-a"],
      ["Command R", "aa-command-r-03-2024"],
      ["Command R+", "aa-command-r-plus-04-2024"],
      ["Jamba 1.5 Large", "aa-jamba-1-5-large"],
      ["Jamba 1.5 Mini", "aa-jamba-1-5-mini"],
      ["Jamba 1.6 Large", "aa-jamba-1-6-large"],
      ["Jamba 1.6 Mini", "aa-jamba-1-6-mini"],
      ["Gemma 2 (9B)", "gemma-2-9b"],
      ["Gemma 2 (27B)", "gemma-2-27b"],
      ["Mixtral (8x7B)", "aa-mixtral-8x7b-instruct"],
      ["AlephProver", "alephprover"],
      ["Aristotle", "aristotle"],
    ];
    for (const [label, id] of cases) {
      const result = normalizeLabel(label);
      expect(result.ok, "unknown VALS label: " + label).toBe(true);
      if (result.ok) expect(result.modelId).toBe(id);
    }
  });
  it("unknown label is flagged not guessed", () => {
    expect(normalizeLabel("Nova Micro 2").ok).toBe(false);
  });
  it("never files a router, a stealth model or an unreleased early build under a released model", () => {
    // GameFeel's board: the router read as a bare GPT-6, and each Early build took the id its release will get.
    for (const label of ["gpt-6-auto (astra+luna)", "GPT-6 Auto", "Space Bunny", "Qwen-4-27B-Early", "Qwen-4-Flash-Early", "Qwen 4 27B Early (xhigh)"]) expect(normalizeLabel(label, "max").ok, label).toBe(false);
    // Their neighbors still resolve, and "auto" as a reasoning setting is not a router.
    expect(normalizeLabel("gpt-6-luna", "Max")).toMatchObject({ modelId: "gpt-6-luna", effort: "max" });
    expect(normalizeLabel("GPT-6 Astra (high)")).toMatchObject({ modelId: "gpt-6-astra", effort: "high" });
    expect(normalizeLabel("GPT-6 (auto reasoning)")).toMatchObject({ modelId: "gpt-6" });
    expect(normalizeLabel("Muse Spark 1.3 (auto reasoning)")).toMatchObject({ modelId: "muse-spark-1.3" });
    expect(normalizeLabel("Qwen-3.8-Flash-Next", "XHigh")).toMatchObject({ modelId: "qwen-3.8-flash", effort: "xhigh" });
  });
});

describe("a tier named in the label is its own model", () => {
  const id = (label: string, effort?: string) => { const n = normalizeLabel(label, effort); return n.ok ? n.modelId : undefined; };
  it("keeps SWE-2 Flash apart from SWE-2, at every effort", () => {
    expect(id("SWE-2")).toBe("swe-2");
    for (const label of ["SWE-2 Flash", "swe-2-flash", "swe 2 flash"]) expect(id(label, "max")).toBe("swe-2-flash");
    expect(normalizeLabel("SWE-2 Flash", "low")).toMatchObject({ modelName: "SWE 2 Flash", labId: "cognition", effort: "low" });
  });
  it("still reads SWE-2's own labels as SWE-2", () => {
    expect(id("SWE-2 (*using devin)")).toBe("swe-2");
    expect(id("SWE-1.6")).toBe("swe-1.6");
  });
  it("keeps GLM-5.3 FlashX apart from GLM-5.3 and its Flash", () => {
    expect(id("GLM-5.3 FlashX")).toBe("glm-5.3-flashx");
    expect(id("GLM-5.3 Flash")).toBe("glm-5.3-flash");
    expect(id("GLM-5.3")).toBe("glm-5.3");
  });
});

describe("labs hiding in other", () => {
  it("files Cohere's Command and AI21's Jamba under their labs, with the ids Artificial Analysis gave them", () => {
    for (const [label, id, lab] of [["Command A", "aa-command-a", "cohere"], ["Command R", "aa-command-r-03-2024", "cohere"], ["Command R+", "aa-command-r-plus-04-2024", "cohere"], ["Jamba 1.5 Large", "aa-jamba-1-5-large", "ai21"], ["Jamba 1.6 Mini", "aa-jamba-1-6-mini", "ai21"]])
      expect(normalizeLabel(label), label).toMatchObject({ modelId: id, labId: lab });
  });
  it("files Nex-N2-Pro under Nex AGI and Step 5 under StepFun", () => {
    expect(normalizeLabel("Nex-N2-Pro")).toMatchObject({ modelId: "nex-n2-pro", labId: "nex-agi" });
    expect(normalizeLabel("Step 5 Preview")).toMatchObject({ labId: "stepfun" });
  });
  it("leaves a model nobody can place under other, never a guessed lab", () => {
    for (const label of ["AlephProver", "Aristotle"]) expect(normalizeLabel(label), label).toMatchObject({ ok: true, labId: "other" });
  });
});
