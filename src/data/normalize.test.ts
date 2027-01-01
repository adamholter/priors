import { describe, expect, it } from "vitest";
import { inferredEffort, normalizeLabel } from "./normalize";

// A few labels per rule. A new parsing defect goes in scripts/benchmarks/fixtures/identity-cases.json (docs/data.md).
const cases: Record<string, [string, string, string | undefined][]> = {
  "reads the effort from brackets, parentheses, a trailing word or a slug suffix, and leaves it unset when the label has none":
    [
      ["Opus 4.8 Adaptive Reasoning Max Effort", "claude-opus-4.8", "max"],
      ["Opus 4.8 Max", "claude-opus-4.8", "max"],
      ["claude-opus-4.8 [xhigh]", "claude-opus-4.8", "xhigh"],
      ["gpt-5.5 (high)", "gpt-5.5", "high"],
      ["GPT-5.5 xhigh", "gpt-5.5", "xhigh"],
      ["claude-opus-4-6-high", "claude-opus-4.6", "high"],
      ["Inkling (high reasoning)", "inkling", "high"],
      ["Claude Opus 4.8", "claude-opus-4.8", undefined],
    ],
  "drops provider prefixes, dates, preview and thinking words, and reads underscores and dashes as version points": [
    ["anthropic/claude-sonnet-4.6", "claude-sonnet-4.6", undefined],
    ["Thinking Machines: Inkling 2 Mini", "inkling-2-mini", undefined],
    ["gemini_2_5_pro_exp_03_25", "gemini-2.5-pro", undefined],
    ["Gemini 3.1 Pro Preview", "gemini-3.1-pro", undefined],
    ["Claude 3.5 Haiku Latest", "claude-haiku-3.5", undefined],
    ["GPT-4 Turbo (2024-04-09)", "gpt-4-turbo", undefined],
    ["GLM-4-Plus (0111)", "glm-4-plus", undefined],
    ["Grok 4.20 Beta 1", "grok-4.20", undefined],
    ["DeepSeek V4 Pro (Reasoning)", "deepseek-v4-pro", undefined],
    ["Grok 5 (Thinking)", "grok-5", undefined],
    ["qwen3.7-max", "qwen-3.7-max", undefined],
  ],
  "a product, tier or mode named in the label is its own model, never its base": [
    ["x-ai/grok-4.20-multi-agent-beta", "grok-4.20-multi-agent", undefined],
    ["z-ai/glm-5-turbo", "glm-5-turbo", undefined],
    ["GPT-5.3-Codex-Spark", "gpt-5.3-codex-spark", undefined],
    ["DeepSeek-V4-Flash-Vision-Exp", "deepseek-v4-flash-vision", undefined],
    ["qwen3-coder-plus", "qwen-3-coder-plus", undefined],
    ["Kimi K2 Thinking Turbo", "kimi-k2-thinking", undefined],
    ["Kimi K2.5 (Thinking)", "kimi-k2.5", undefined],
    ["kimi-k2.7-code", "kimi-k2.7-code", undefined],
    ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", undefined],
    ["GPT-4o mini", "gpt-4o-mini", undefined],
    ["Claude Mythos 5.2", "claude-mythos-5.2", undefined],
    ["Claude Mythos Preview", "claude-mythos-preview", undefined],
    // Deep Think once fell on plain Gemini 3 and made a false ARC-AGI-2 frontier step.
    ["Gemini 3 Deep Think (2/26)", "gemini-3-deep-think", undefined],
    ["Gemini 3 Deep Think (Preview)", "gemini-3-deep-think-preview", undefined],
    // o1-preview's rows once sat on o1 and moved o1's release date to Sept 2024.
    ["openai/o1-preview-2024-09-12", "o1-preview", undefined],
    ["o1-2024-12-17 (high)", "o1", "high"],
    // Inkling 2 Small is a new 594B model, not the original 975B Inkling: it was filed under "inkling" until the rule read the generation.
    ["Inkling 2 Small", "inkling-2-small", undefined],
    ["Inkling Small", "inkling-small", undefined],
  ],
  "Gemini 4's element tiers are separate models, with or without the version, and Argon keeps the bare id": [
    ["Gemini 4 Carbon (High)", "gemini-4-carbon", "high"],
    ["Gemini 4 Argon (High)", "gemini-4", "high"],
    ["Gemini Neon", "gemini-4-neon", undefined],
    ["Gemini Helium (Xhigh)", "gemini-4-helium", "xhigh"],
    ["google/gemini-helium", "gemini-4-helium", undefined],
    ["Gemini 4 Helium (xHigh)", "gemini-4-helium", "xhigh"],
    ["Google: Gemini Helium Latest", "gemini-4-helium", undefined],
    ["Gemini Argon", "gemini-4", undefined],
  ],
  // The cyber models sat on the general ones, Codex Max was an effort of Codex, and the October 2024 Sonnet shared June's row.
  "models once filed under a sibling": [
    ["GPT-6.2-Cyber", "gpt-6.2-cyber", undefined],
    ["GPT-5.1-Codex-Max (xhigh)", "gpt-5.1-codex-max", "xhigh"],
    ["GPT-5.1 Codex (max)", "gpt-5.1-codex", "max"],
    ["Claude 3.5 Sonnet (Oct '24)", "claude-sonnet-3.6", undefined],
    ["Claude 3.5 Sonnet v2", "claude-sonnet-3.6", undefined],
  ],
  // These once all fell on the bare model, or read "2026" as a revision.
  "a full DeepSeek date names a checkpoint, and the launch checkpoint keeps the bare id": [
    ["DeepSeek 4.1 Flash 1017", "deepseek-v4.1-flash-1017", undefined],
    ["DeepSeek-V4.1-Flash-20261017 (Max)", "deepseek-v4.1-flash-1017", "max"],
    ["DeepSeek-V4.1-Flash-20260910 (Max)", "deepseek-v4.1-flash", "max"],
    ["deepseek-v4.1-flash-2026-09-10-high", "deepseek-v4.1-flash", "high"],
    ["deepseek-v4-pro (high, 20260813)", "deepseek-v4-pro-0813", "high"],
    ["deepseek-v4-pro", "deepseek-v4-pro", undefined],
  ],
  // AA's "Muse Ember (Xhigh)" was its own model beside "Muse Ember (Max)", so the cost chart labeled Muse Ember twice.
  "an effort on Muse Wonder or Muse Ember is an effort, not another model, with or without Meta's brand": [
    ["Muse Wonder (High)", "aa-muse-wonder", "high"],
    ["Muse Wonder Full (Max)", "aa-muse-wonder-full", "max"],
    ["Muse Ember (Xhigh)", "aa-muse-ember", "xhigh"],
    ["muse-ember-1.0", "aa-muse-ember", undefined],
    ["Muse Ember 1.1 (Max)", "muse-ember-1.1", "max"],
    ["meta/muse-ember-1-1", "muse-ember-1.1", undefined],
    ["Ember 1.1", "muse-ember-1.1", undefined],
    ["muse-ember-1.1-high", "muse-ember-1.1", "high"],
    // Vals drops Meta's brand: its "Wonder Full" landed on an orphan model instead of Muse Wonder Full.
    ["Wonder Full", "aa-muse-wonder-full", undefined],
    ["Wonder", "aa-muse-wonder", undefined],
    // SWE-sweep puts OpenAI's codename first and drops "GPT".
    ["Astra 6.2 (max)", "gpt-6.2-astra", "max"],
    ["Luna 5.6", "gpt-5.6-luna", undefined],
    ["Terra 6.1 (max)", "gpt-6.1-terra", "max"],
    // Subquadratic's Savant: LLM Chess writes the slug with its effort, the Singularity Index drops the brand.
    ["subq-savant-1.4-high", "subq-savant-1.4", "high"],
    ["SubQ Savant 1.4", "subq-savant-1.4", undefined],
    ["SubQ Savant 1.5", "aa-subq-savant-1-5", undefined],
    ["Savant 1.5", "aa-subq-savant-1-5", undefined],
    // StepFun's Step 5 and its preview are two models: boards that ran both score them apart.
    ["Step 5", "step-5", undefined],
    ["Step 5 (high)¹", "step-5", "high"],
    ["Stepfun Step 5", "step-5", undefined],
    ["Step 5 Preview (high)", "aa-step-5", "high"],
    // Boards that respell a model already in the catalog.
    ["Quasar 1.2 358B (max)", "aa-quasar-1-2-358b", "max"],
    ["Midm K 3.0 Pro", "aa-midm-k-3-0-pro", undefined],
    ["Solar Mini 4.5", "aa-solar-mini-4-5", undefined],
    ["MAI-Code-2.1", "aa-mai-code-2-1", undefined],
    ["glm-5p4", "glm-5.4", undefined],
    ["bytedance-seed/seed-2-1-turbo", "seed-2.1-turbo", undefined],
  ],
  "reads each family's plain id, and keeps the id a model was first listed under": [
    ["Kimi K2.6", "kimi-k2.6", undefined],
    ["glm-5.1", "glm-5.1", undefined],
    ["minimax-m3", "minimax-m3", undefined],
    ["grok-build-0.1", "grok-build-0.1", undefined],
    ["gpt-oss-120b", "gpt-oss-120b", undefined],
    ["Muse Spark Open", "aa-muse-spark-open", undefined],
    ["Ergo 1.0", "aa-amazon-ergo", undefined],
    ["Amazon Ergo", "aa-amazon-ergo", undefined],
    // A thinking budget is a setting, not a version ("claude-sonnet-1024").
    ["claude-3-7-sonnet_thinking_1024", "claude-sonnet-3.7", undefined],
  ],
};

describe("normalizeLabel", () => {
  it("preserves the release number while merging equivalent label forms", () => {
    for (const label of ["Grok 4.5 (High)", "x-ai/grok-4.5-high", "grok-4-5 [high]", "SpaceXAI: Grok 4.5 High"]) {
      expect(normalizeLabel(label), label).toMatchObject({ modelId: "grok-4.5", effort: "high" });
      expect(normalizeLabel(label.replace(/4([.-])5/, "4$16")), label).toMatchObject({
        modelId: "grok-4.6",
        effort: "high",
      });
    }
  });
  it("keeps Epoch's no-reasoning, sized models, Instant and dated releases distinct", () => {
    expect(normalizeLabel("GPT-6 Astra (none)")).toMatchObject({ effort: "none" });
    expect(normalizeLabel("GPT-6 Astra (low)")).toMatchObject({ effort: "low" });
    expect(normalizeLabel("GPT-5 (minimal)")).toMatchObject({ effort: "minimal" });
    expect(normalizeLabel("Qwen3.6 35B-A3B")).toMatchObject({ modelId: "qwen-3.6-35b-a3b" });
    expect(normalizeLabel("Qwen3.6 27B")).toMatchObject({ modelId: "qwen-3.6-27b" });
    expect(normalizeLabel("Step 5 Preview")).toMatchObject({
      modelId: "aa-step-5",
      modelName: "Step 5 Preview",
      labId: "stepfun",
    });
    expect(normalizeLabel("Qwen3 VL 235B A22B (Reasoning)")).toMatchObject({
      modelId: "qwen-3-vl-235b-a22b",
      modelName: "Qwen 3 VL 235B-A22B",
    });
    expect(normalizeLabel("Qwen3 Omni 30B A3B Instruct")).toMatchObject({ modelId: "qwen-3-omni-30b-a3b" });
    expect(normalizeLabel("Qwen3 Next 80B A3B (Reasoning)")).toMatchObject({
      modelId: "qwen-3-next-80b-a3b",
      modelName: "Qwen 3 Next 80B-A3B",
    });
    expect(normalizeLabel("Qwen3 Coder Next")).toMatchObject({
      modelId: "qwen-3-coder-next",
      modelName: "Qwen 3 Coder Next",
    });
    expect(normalizeLabel("Qwen3 Coder 480B A35B Instruct")).toMatchObject({ modelId: "qwen-3-coder" });
    expect(normalizeLabel("DeepSeek R1 Distill Llama 70B")).toMatchObject({
      modelId: "deepseek-r1-distill-llama-70b",
      modelName: "DeepSeek R1 Distill Llama 70B",
    });
    expect(normalizeLabel("DeepSeek R1 0528 Qwen3 8B")).toMatchObject({
      modelId: "deepseek-r1-0528-distill-qwen-3-8b",
    });
    expect(normalizeLabel("DeepSeek R1 0528 (May '25)")).toMatchObject({ modelId: "deepseek-r1" });
    expect(normalizeLabel("GPT-5.5 Instant")).toMatchObject({ modelId: "gpt-5.5-instant" });
    expect(normalizeLabel("DeepSeek V4 Pro 0813")).toMatchObject({ modelId: "deepseek-v4-pro-0813" });
    expect(normalizeLabel("DeepSeek V4 Pro")).toMatchObject({ modelId: "deepseek-v4-pro" });
  });
  it("normalizes exact VALS catalog labels for current frontier models", () => {
    expect(normalizeLabel("Gemma 4 31B IT")).toMatchObject({ modelId: "gemma-4-31b-it", labId: "google" });
    expect(normalizeLabel("Ling 3.0 Flash")).toMatchObject({ modelId: "ling-3.0-flash", labId: "ant-group" });
    expect(normalizeLabel("Ling 3.0 Flash Fin")).toMatchObject({ modelId: "ling-3.0-flash-fin", labId: "ant-group" });
    expect(normalizeLabel("LingSante 3.1 Flash")).toMatchObject({
      modelId: "aa-lingsante-3-1-flash",
      labId: "ant-group",
    });
    expect(normalizeLabel("Hunyuan 4 Flash")).toMatchObject({ modelId: "hy-4-flash", labId: "tencent" });
    for (const label of ["Hy4.1 flash", "tencent/hy4.1-flash", "Hy4.1 Flash (high)"])
      expect(normalizeLabel(label)).toMatchObject({ modelId: "hy-4.1-flash", modelName: "Hy4.1 Flash" });
    expect(normalizeLabel("Nemotron 3 Ultra")).toMatchObject({ modelId: "nemotron-3-ultra", labId: "nvidia" });
    expect(normalizeLabel("Nemotron 3.5 Lightning")).toMatchObject({
      modelId: "nemotron-3.5-lightning",
      labId: "nvidia",
    });
    expect(normalizeLabel("Mercury 2.5")).toMatchObject({ modelId: "mercury-2.5", labId: "inception" });
    expect(normalizeLabel("Laguna M.1")).toMatchObject({ modelId: "laguna-m-1", labId: "poolside" });
    expect(normalizeLabel("Laguna XS.2")).toMatchObject({ modelId: "laguna-xs-2", labId: "poolside" });
  });
  it("preserves a separate effort on Max and Medium model tiers", () => {
    expect(normalizeLabel("Qwen 3.7 Max", "high")).toMatchObject({ modelId: "qwen-3.7-max", effort: "high" });
    expect(normalizeLabel("Qwen 3.7 Max (low)")).toMatchObject({ modelId: "qwen-3.7-max", effort: "low" });
    expect(normalizeLabel("Mistral Medium 3.5", "high")).toMatchObject({
      modelId: "mistral-medium-3.5",
      effort: "high",
    });
  });
  for (const [rule, rows] of Object.entries(cases)) {
    it(rule, () => {
      for (const [label, id, effort] of rows) {
        const r = normalizeLabel(label);
        expect(r.ok, `unknown: ${label} -> ${r.cleaned}`).toBe(true);
        if (r.ok) {
          expect(r.modelId, label).toBe(id);
          expect(r.effort, label).toBe(effort);
        }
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
    for (const label of ["Hy4 preview", "tencent/hy4-preview", "Tencent: Hy4 preview", "Hy Hy4 preview", "hy4-preview"])
      expect(normalizeLabel(label)).toMatchObject({
        ok: true,
        modelId: "hy-4-preview",
        modelName: "Hy4 preview",
        labId: "tencent",
      });
    expect(normalizeLabel("Hy4 preview (high reasoning)")).toMatchObject({ modelId: "hy-4-preview", effort: "high" });
    for (const label of ["Hy4", "tencent/hy4", "Tencent: Hy4"])
      expect(normalizeLabel(label)).toMatchObject({ ok: true, modelId: "hy-4", modelName: "Hy4" });
  });
  it("distinct models are not merged", () => {
    const a = normalizeLabel("GPT-5.5"),
      b = normalizeLabel("GPT-5.5 mini"),
      c = normalizeLabel("GPT-5.4"),
      d = normalizeLabel("GPT-5.6 Sol"),
      e = normalizeLabel("GPT-5.6 Terra");
    expect(new Set([a, b, c, d, e].map((x) => (x.ok ? x.modelId : "?"))).size).toBe(5);
  });
  it("unknown label is flagged not guessed", () => {
    expect(normalizeLabel("Nova Micro 2").ok).toBe(false);
  });
  it("never files a router, a stealth model or an unreleased early build under a released model", () => {
    // GameFeel's board: the router read as a bare GPT-6, and each Early build took the id its release will get.
    for (const label of [
      "gpt-6-auto (astra+luna)",
      "GPT-6 Auto",
      "Space Bunny",
      "Qwen-4-27B-Early",
      "Qwen-4-Flash-Early",
      "Qwen 4 27B Early (xhigh)",
    ])
      expect(normalizeLabel(label, "max").ok, label).toBe(false);
    // Their neighbors still resolve, and "auto" as a reasoning setting is not a router.
    expect(normalizeLabel("gpt-6-luna", "Max")).toMatchObject({ modelId: "gpt-6-luna", effort: "max" });
    expect(normalizeLabel("GPT-6 Astra (high)")).toMatchObject({ modelId: "gpt-6-astra", effort: "high" });
    expect(normalizeLabel("GPT-6 (auto reasoning)")).toMatchObject({ modelId: "gpt-6" });
    expect(normalizeLabel("Muse Spark 1.3 (auto reasoning)")).toMatchObject({ modelId: "muse-spark-1.3" });
    expect(normalizeLabel("Qwen-3.8-Flash-Next", "XHigh")).toMatchObject({
      modelId: "qwen-3.8-flash",
      effort: "xhigh",
    });
  });
});

describe("a tier named in the label is its own model", () => {
  const id = (label: string, effort?: string) => {
    const n = normalizeLabel(label, effort);
    return n.ok ? n.modelId : undefined;
  };
  it("keeps SWE-2 Flash apart from SWE-2, at every effort", () => {
    expect(id("SWE-2")).toBe("swe-2");
    for (const label of ["SWE-2 Flash", "swe-2-flash", "swe 2 flash"]) expect(id(label, "max")).toBe("swe-2-flash");
    expect(normalizeLabel("SWE-2 Flash", "low")).toMatchObject({
      modelName: "SWE 2 Flash",
      labId: "cognition",
      effort: "low",
    });
  });
  it("keeps GLM-5.3 FlashX apart from GLM-5.3 and its Flash", () => {
    expect(id("GLM-5.3 FlashX")).toBe("glm-5.3-flashx");
    expect(id("GLM-5.3 Flash")).toBe("glm-5.3-flash");
    expect(id("GLM-5.3")).toBe("glm-5.3");
  });
  it("keeps Kimi K3.2 Flash apart from a bare Kimi K3.2, while Pro stays the base", () => {
    for (const label of [
      "Kimi K3.2 Flash",
      "kimi-k3-2-flash",
      "moonshotai/kimi-k3.2-flash",
      "MoonshotAI: Kimi K3.2 Flash",
    ])
      expect(normalizeLabel(label)).toMatchObject({
        ok: true,
        modelId: "kimi-k3.2-flash",
        modelName: "Kimi K3.2 Flash",
        labId: "moonshot",
      });
    expect(normalizeLabel("Kimi K3.2 Flash (Max)")).toMatchObject({ modelId: "kimi-k3.2-flash", effort: "max" });
    expect(normalizeLabel("kimi-k3.2-flash-high")).toMatchObject({ modelId: "kimi-k3.2-flash", effort: "high" });
    expect(id("Kimi K3.2")).toBe("kimi-k3.2");
    expect(id("Kimi K3.1 Pro (Max)")).toBe("kimi-k3.1");
    expect(id("kimi-k2.7-code")).toBe("kimi-k2.7-code");
  });
  it("keeps Mistral 5 Nano and Mistral 5 Flash apart, however a board writes them", () => {
    for (const label of [
      "Mistral 5 Nano",
      "Mistral 5.0 Nano",
      "mistral-5-0-nano",
      "mistralai/mistral-5-nano",
      "mistral: mistral 5 nano",
      "Mistral 5 Nano Preview",
    ])
      expect(normalizeLabel(label)).toMatchObject({
        ok: true,
        modelId: "mistral-5-nano",
        modelName: "Mistral 5 Nano",
        labId: "mistral",
      });
    for (const label of [
      "Mistral 5 Flash",
      "Mistral 5.0 Flash",
      "mistral-5-0-flash",
      "mistralai/mistral-5-flash",
      "Mistral: Mistral 5 Flash",
      "Mistral 5 Flash Preview",
    ])
      expect(normalizeLabel(label)).toMatchObject({
        ok: true,
        modelId: "mistral-5-flash",
        modelName: "Mistral 5 Flash",
        labId: "mistral",
      });
    expect(normalizeLabel("Mistral 5 Flash Preview (Max)")).toMatchObject({
      modelId: "mistral-5-flash",
      effort: "max",
    });
    expect(normalizeLabel("mistral-5-flash-high")).toMatchObject({ modelId: "mistral-5-flash", effort: "high" });
    expect(normalizeLabel("Mistral 5 Nano (Max)", "max")).toMatchObject({ modelId: "mistral-5-nano", effort: "max" });
    // Tiers written before the version are unchanged.
    expect(id("Mistral Medium 3.5", "high")).toBe("mistral-medium-3.5");
    expect(id("Mistral Small 4")).toBe("mistral-small-4");
    expect(id("Mistral Large 4")).toBe("mistral-large-4");
    expect(id("mistral-large-2411")).toBe("mistral-large-2411");
  });
});

describe("labs hiding in other", () => {
  it("reads a checkpoint date as a date, never as a version", () => {
    for (const [label, id] of [
      ["gpt-5-2025-08-07 (high)", "gpt-5"],
      ["grok-4-0709", "grok-4"],
      ["kimi-k2-0905", "kimi-k2"],
      ["deepseek-r1-0528", "deepseek-r1"],
      ["deepseek-r1-0528-qwen3-8b", "deepseek-r1-0528-distill-qwen-3-8b"],
      ["claude-opus-4-6", "claude-opus-4.6"],
      ["claude-opus-4-5-20251101", "claude-opus-4.5"],
    ])
      expect(normalizeLabel(label), label).toMatchObject({ modelId: id });
  });
  it("gives every spelling of one model one id, and Command A+ and Ling's vision model their own", () => {
    for (const l of ["Nemotron 3 Ultra", "Nemotron 3 Ultra (high)", "Nemotron 3 Ultra 550B A55B (Reasoning)"])
      expect(normalizeLabel(l), l).toMatchObject({ modelId: "nemotron-3-ultra" });
    for (const l of [
      "Nemotron 3.5 Lightning",
      "nvidia/nemotron-3.5-lightning",
      "Nemotron Lightning 3.5 30B A3B (Thinking)",
    ])
      expect(normalizeLabel(l), l).toMatchObject({ modelId: "nemotron-3.5-lightning" });
    for (const [l, id] of [
      ["Command A+", "aa-command-a-plus"],
      ["command-a", "aa-command-a"],
      ["Command R+", "aa-command-r-plus-04-2024"],
      ["Ling-3.0-flash-VL", "ling-3.0-flash-vl"],
      ["inclusionai/ling-3.0-flash", "ling-3.0-flash"],
    ])
      expect(normalizeLabel(l), l).toMatchObject({ modelId: id });
  });
  it("files Cohere's Command and AI21's Jamba under their labs, with the ids Artificial Analysis gave them", () => {
    for (const [label, id, lab] of [
      ["Command A", "aa-command-a", "cohere"],
      ["Command R", "aa-command-r-03-2024", "cohere"],
      ["Command R+", "aa-command-r-plus-04-2024", "cohere"],
      ["Jamba 1.5 Large", "aa-jamba-1-5-large", "ai21"],
      ["Jamba 1.6 Mini", "aa-jamba-1-6-mini", "ai21"],
    ])
      expect(normalizeLabel(label), label).toMatchObject({ modelId: id, labId: lab });
  });
  it("files Nex-N2-Pro under Nex AGI and Step 5 under StepFun", () => {
    expect(normalizeLabel("Nex-N2-Pro")).toMatchObject({ modelId: "nex-n2-pro", labId: "nex-agi" });
    expect(normalizeLabel("Step 5 Preview")).toMatchObject({ labId: "stepfun" });
  });
  it("leaves a model nobody can place under other, never a guessed lab", () => {
    for (const label of ["AlephProver", "Aristotle"])
      expect(normalizeLabel(label), label).toMatchObject({ ok: true, labId: "other" });
  });
});

describe("inferredEffort", () => {
  it.each([
    ["Gemini 4 Neon", "xhigh"],
    ["Gemini 4 Hydrogen", "xhigh"],
    ["Gemini 4 Helium", "xhigh"],
    ["Gemini 4 Carbon", "high"],
    ["Gemini 4 Argon", "high"],
    ["Claude Opus 5.5", "max"],
  ])("uses the highest supported effort seen for a bare %s label", (label, expected) => {
    const n = normalizeLabel(label);
    if (!n.ok) throw new Error(label);
    expect(n.effort).toBeUndefined();
    expect(inferredEffort(n.modelId, new Set(["high", "xhigh", "max", "persistent"]))).toBe(expected);
  });

  it("never invents an unseen setting or infers persistent", () => {
    expect(inferredEffort("gemini-4-neon", new Set(["medium", "max"]))).toBe("medium");
    expect(inferredEffort("gemini-4", new Set(["none", "minimal", "xhigh", "max"]))).toBe("default");
    expect(inferredEffort("other", new Set(["persistent"]))).toBe("default");
    expect(inferredEffort("other", undefined)).toBe("default");
  });
});
