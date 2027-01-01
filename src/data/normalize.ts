import { LABELED_MODELS, type LabeledModel } from "./model-labels";
import { EFFORT_ORDER, type Effort, type Lab } from "./types";

/**
 * Model identity normalization. Labels differ across sources
 * ("Opus 4.8 Adaptive Reasoning Max Effort", "opus-4.8 [max]", "Claude Opus 4.8 Thinking (max)").
 * We strip provider prefixes, punctuation, and effort words, then match against known
 * families. Anything unmatched is returned as `unknown` and excluded from ranking until
 * an alias is added to ALIASES below.
 */

export const LABS: Lab[] = [
  { id: "anthropic", name: "Anthropic", color: "#C96A4A" },
  { id: "openai", name: "OpenAI", color: "#2B2B2B" },
  { id: "google", name: "Google", color: "#3B78D8" },
  { id: "meta", name: "Meta", color: "#1F9E8A" },
  { id: "xai", name: "xAI", color: "#7B4FD8" },
  { id: "deepseek", name: "DeepSeek", color: "#2F4FB0" },
  { id: "alibaba", name: "Alibaba", color: "#B0409A" },
  { id: "moonshot", name: "Moonshot", color: "#5C8A2E" },
  { id: "mistral", name: "Mistral", color: "#E0742A" },
  { id: "zhipu", name: "Zhipu", color: "#8A8A80" },
  { id: "minimax", name: "MiniMax", color: "#D9A441" },
  { id: "xiaomi", name: "Xiaomi", color: "#8B5A33" },
  { id: "cognition", name: "Cognition", color: "#3A6B5E" },
  { id: "thinking-machines", name: "Thinking Machines", color: "#6B5B95" },
  { id: "tencent", name: "Tencent", color: "#2E7D9A" },
  { id: "cursor", name: "Cursor", color: "#444444" },
  // Brand colors, moved off the one grey that meant "no color" and nudged where they sat within ΔE 6 of a lab above (OKLab, as DARK_LAB_COLORS).
  { id: "ant-group", name: "Ant Group", color: "#1677FF" },
  { id: "nvidia", name: "NVIDIA", color: "#76B900" },
  { id: "inception", name: "Inception", color: "#576C7F" },
  { id: "poolside", name: "Poolside", color: "#584BE7" },
  { id: "baidu", name: "Baidu", color: "#2932E1" },
  { id: "bytedance", name: "ByteDance", color: "#00B4C8" },
  { id: "microsoft", name: "Microsoft", color: "#00A4EF" },
  { id: "stepfun", name: "StepFun", color: "#005AFF" },
  { id: "cohere", name: "Cohere", color: "#C77DDB" },
  { id: "elevenlabs", name: "ElevenLabs", color: "#7A6F5D" },
  { id: "meituan", name: "Meituan", color: "#FFC300" },
  { id: "dots-studio", name: "Dots Studio", color: "#FF2442" },
  { id: "deepgram", name: "Deepgram", color: "#C94BF0" },
  { id: "fireworks", name: "Fireworks", color: "#6720FF" },
  { id: "assemblyai", name: "AssemblyAI", color: "#5B32CC" },
  { id: "cartesia", name: "Cartesia", color: "#2E9E4A" },
  { id: "openbmb", name: "OpenBMB", color: "#656AF1" },
  { id: "opengvlab", name: "OpenGVLab", color: "#0064A3" },
  { id: "mbzuai", name: "MBZUAI", color: "#6293ED" },
  { id: "lm-provers", name: "LM Provers", color: "#393B5D" },
  { id: "inworld", name: "Inworld", color: "#678192" },
  { id: "reson8", name: "Reson8", color: "#737CDB" },
  // Labs Artificial Analysis credits models to (they sat under `other`): the logo's brand color, nudged until it is at least ΔE 4.7 (OKLab) from every lab above.
  { id: "sk-telecom", name: "SK Telecom", color: "#E1002A" },
  { id: "agnes-ai", name: "Agnes AI", color: "#1521A9" },
  { id: "swiss-ai", name: "Swiss AI Initiative", color: "#CC3D36" },
  { id: "apodex", name: "Apodex", color: "#32C2B6" },
  { id: "servicenow", name: "ServiceNow", color: "#62A88F" },
  { id: "snowflake", name: "Snowflake", color: "#2EB8EB" },
  { id: "celeris", name: "Celeris", color: "#FF8A75" },
  { id: "deep-cogito", name: "Deep Cogito", color: "#4F84FF" },
  { id: "databricks", name: "Databricks", color: "#E4462F" },
  { id: "lg-ai-research", name: "LG AI Research", color: "#C00C3F" },
  { id: "tii", name: "TII", color: "#8545FA" },
  { id: "ai9stars", name: "AI9Stars", color: "#7661C3" },
  { id: "ibm", name: "IBM", color: "#1A5CDC" },
  { id: "naver", name: "Naver", color: "#03C75A" },
  { id: "multiverse-computing", name: "Multiverse Computing", color: "#E23A56" },
  { id: "prime-intellect", name: "Prime Intellect", color: "#4D5A4D" },
  { id: "ai21", name: "AI21 Labs", color: "#C74667" },
  { id: "joy-ai", name: "Joy Future Academy", color: "#F15862" },
  { id: "china-mobile", name: "China Mobile", color: "#0F91DF" },
  { id: "ifm", name: "Institute of Foundation Models", color: "#0461C0" },
  { id: "kuaishou", name: "Kuaishou", color: "#FF4906" },
  { id: "liquid-ai", name: "Liquid AI", color: "#7632E6" },
  { id: "korea-telecom", name: "Korea Telecom", color: "#B30716" },
  { id: "ai2", name: "Allen AI", color: "#F0529C" },
  { id: "motif-technologies", name: "Motif Technologies", color: "#849FEC" },
  { id: "nanbeige", name: "Nanbeige", color: "#023C3E" },
  { id: "amazon", name: "Amazon", color: "#FF9900" },
  { id: "openchat", name: "OpenChat", color: "#5463D0" },
  { id: "perplexity", name: "Perplexity", color: "#0C8F99" },
  { id: "reflection", name: "Reflection", color: "#195428" },
  { id: "reka", name: "Reka", color: "#3F5C8A" },
  { id: "sarvam", name: "Sarvam AI", color: "#9D9B96" },
  { id: "upstage", name: "Upstage", color: "#8C60FD" },
  { id: "trillion-labs", name: "Trillion Labs", color: "#333A37" },
  { id: "arcee", name: "Arcee AI", color: "#207E79" },
  { id: "nex-agi", name: "Nex AGI", color: "#0840BE" },
  // The same companies as xai and google: SpaceXAI is xAI's new name, Google Cloud serves Google's models.
  { id: "spacexai", name: "SpaceXAI", color: "#7B4FD8" },
  { id: "google-cloud", name: "Google Cloud", color: "#3B78D8" },
  { id: "subquadratic", name: "Subquadratic", color: "#3F7D3C" },
  { id: "other", name: "Other", color: "#A3A39B" },
];

export const EFFORT_WORDS: Record<string, Effort> = {
  low: "low",
  minimal: "minimal",
  min: "minimal",
  none: "none",
  medium: "medium",
  med: "medium",
  mid: "medium",
  default: "medium",
  high: "high",
  hi: "high",
  xhigh: "xhigh",
  "x-high": "xhigh",
  "extra high": "xhigh",
  "extra-high": "xhigh",
  "very high": "xhigh",
  max: "max",
  maximum: "max",
  "max effort": "max",
  ultra: "max",
  xmax: "max",
  persistent: "persistent",
};

const cap = (w: string) => w[0].toUpperCase() + w.slice(1);

/** family regex -> canonical id + display name + lab. Order matters (most specific first). */
const FAMILIES: {
  re: RegExp;
  id: (m: RegExpMatchArray) => string;
  name: (m: RegExpMatchArray) => string;
  lab: string;
  reasoning?: boolean;
}[] = [
  // Derived releases retain their own identity, independent of the base-model note.
  // Separate products whose names contain their base model's: without these they matched the base and one row overwrote the other.
  {
    re: /\bgrok[\s-]*(\d+(?:\.\d+)?)[\s-]*(?:beta[\s-]*)?multi[\s-]*agent\b/,
    id: (m) => `grok-${m[1]}-multi-agent`,
    name: (m) => `Grok ${m[1]} Multi-Agent`,
    lab: "xai",
    reasoning: true,
  },
  {
    re: /\bglm[\s-]*(\d+(?:\.\d+)?)[\s-]*(turbo|plus)\b/,
    id: (m) => `glm-${m[1]}-${m[2]}`,
    name: (m) => `GLM ${m[1]} ${cap(m[2])}`,
    lab: "zhipu",
    reasoning: true,
  },
  {
    re: /\bgpt[\s-]*(\d+(?:\.\d+)?)[\s-]*codex[\s-]*spark\b/,
    id: (m) => `gpt-${m[1]}-codex-spark`,
    name: (m) => `GPT-${m[1]} Codex Spark`,
    lab: "openai",
    reasoning: true,
  },
  { re: /\bgpt[\s-]*4[\s-]*turbo\b/, id: () => "gpt-4-turbo", name: () => "GPT-4 Turbo", lab: "openai" },
  {
    re: /\bdeepseek[\s-]*v?(\d+(?:\.\d+)?)[\s-]*flash[\s-]*vision\b/,
    id: (m) => `deepseek-v${m[1]}-flash-vision`,
    name: (m) => `DeepSeek V${m[1]} Flash Vision`,
    lab: "deepseek",
    reasoning: true,
  },
  {
    re: /\bqwen[\s-]*(\d+(?:\.\d+)?)[\s-]*coder[\s-]*plus\b/,
    id: (m) => `qwen-${m[1]}-coder-plus`,
    name: (m) => `Qwen ${m[1]} Coder Plus`,
    lab: "alibaba",
  },
  { re: /\bnex[\s-]*n2[\s-]*pro\b/, id: () => "nex-n2-pro", name: () => "Nex-N2-Pro", lab: "nex-agi", reasoning: true },
  // Anthropic
  // The older "Claude <version> <tier>" order. Claude 3.5 Sonnet is left out: it names two models, told apart in `normalizeLabel`.
  {
    re: /\bclaude[\s-]*(3|3\.7|4|4\.1|4\.5)[\s-]*(opus|sonnet|haiku)\b|\bclaude[\s-]*(3\.5)[\s-]*(opus|haiku)\b/,
    id: (m) => `claude-${m[2] ?? m[4]}-${m[1] ?? m[3]}`,
    name: (m) => `${cap(m[2] ?? m[4])} ${m[1] ?? m[3]}`,
    lab: "anthropic",
    reasoning: true,
  },
  {
    re: /\b(?:claude[\s-]*)?fable[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `claude-fable-${m[1]}`,
    name: (m) => `Fable ${m[1]}`,
    lab: "anthropic",
    reasoning: true,
  },
  {
    re: /\b(?:claude[\s-]*)?opus[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `claude-opus-${m[1]}`,
    name: (m) => `Opus ${m[1]}`,
    lab: "anthropic",
    reasoning: true,
  },
  {
    re: /\b(?:claude[\s-]*)?sonnet[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `claude-sonnet-${m[1]}`,
    name: (m) => `Sonnet ${m[1]}`,
    lab: "anthropic",
    reasoning: true,
  },
  {
    re: /\b(?:claude[\s-]*)?haiku[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `claude-haiku-${m[1]}`,
    name: (m) => `Haiku ${m[1]}`,
    lab: "anthropic",
    reasoning: true,
  },
  // A numbered Mythos is its own model ("Claude Mythos 5.2", seen by the bench radar on 2026-11-13), not the preview.
  {
    re: /\b(?:claude[\s-]*)?mythos[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `claude-mythos-${m[1]}`,
    name: (m) => `Claude Mythos ${m[1]}`,
    lab: "anthropic",
    reasoning: true,
  },
  {
    re: /\b(?:claude[\s-]*)?mythos[\s-]*(preview)?\b/,
    id: () => "claude-mythos-preview",
    name: () => "Mythos Preview",
    lab: "anthropic",
    reasoning: true,
  },
  // OpenAI
  {
    re: /\bgpt[\s-]*oss[\s-]*(\d+)b?\b/,
    id: (m) => `gpt-oss-${m[1]}b`,
    name: (m) => `gpt-oss-${m[1]}b`,
    lab: "openai",
    reasoning: true,
  },
  {
    re: /\bgpt[\s-]*4o[\s-]*(mini)?\b/,
    id: (m) => `gpt-4o${m[1] ? "-mini" : ""}`,
    name: (m) => `GPT-4o${m[1] ? " mini" : ""}`,
    lab: "openai",
  },
  // codenamed variants (Sol/Luna/Terra/Astra...) and tiers are distinct models
  // OpenAI's Cyber models are specialists with their own scores, not GPT-N.
  {
    re: /\bgpt[\s-]*(\d+(?:\.\d+)?)[\s-]*cyber\b/,
    id: (m) => `gpt-${m[1]}-cyber`,
    name: (m) => `GPT-${m[1]} Cyber`,
    lab: "openai",
    reasoning: true,
  },
  {
    re: /\bgpt[\s-]*(\d+(?:\.\d+)?)[\s-]*(mini|nano|pro|codex|sol|luna|terra|astra|chat|instant)(?:[\s-]+(mini|nano|pro|codex))?\b/,
    id: (m) => `gpt-${m[1]}-${m[2]}${m[3] ? "-" + m[3] : ""}`,
    name: (m) => `GPT-${m[1]} ${cap(m[2])}${m[3] ? " " + cap(m[3]) : ""}`,
    lab: "openai",
    reasoning: true,
  },
  // SWE-sweep writes the codename first and drops "GPT" ("Astra 6.2", "Luna 5.6"): the same models.
  {
    re: /^(sol|luna|terra|astra)[\s-]+(\d+(?:\.\d+)?)(?:[\s-]+(mini|nano|pro|codex))?\b/,
    id: (m) => `gpt-${m[2]}-${m[1]}${m[3] ? "-" + m[3] : ""}`,
    name: (m) => `GPT-${m[2]} ${cap(m[1])}${m[3] ? " " + cap(m[3]) : ""}`,
    lab: "openai",
    reasoning: true,
  },
  {
    re: /\bgpt[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `gpt-${m[1]}`,
    name: (m) => `GPT-${m[1]}`,
    lab: "openai",
    reasoning: true,
  },
  {
    re: /\bo(\d)[\s-]*(mini|pro)?\b/,
    id: (m) => `o${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `o${m[1]}${m[2] ? " " + m[2] : ""}`,
    lab: "openai",
    reasoning: true,
  },
  // Google
  {
    re: /\bgemma[\s-]*(\d+(?:\.\d+)?)[\s-]*(\d+(?:\.\d+)?)([bt])(?:[\s-]+(it|instruct))?\b/,
    id: (m) => `gemma-${m[1]}-${m[2]}${m[3]}${m[4] ? "-it" : ""}`,
    name: (m) => `Gemma ${m[1]} ${m[2]}${m[3].toUpperCase()}${m[4] ? " IT" : ""}`,
    lab: "google",
  },
  {
    re: /\bgemini[\s-]*(\d+(?:\.\d+)?)[\s-]*(pro|flash[\s-]*lite|flash|ultra)\b/,
    id: (m) => `gemini-${m[1]}-${m[2].replace(/\s+/g, "-")}`,
    name: (m) => `Gemini ${m[1]} ${m[2].replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\s+/g, " ")}`,
    lab: "google",
    reasoning: true,
  },
  // Gemini 4's codenamed tiers (chemical elements) are distinct models (like GPT's Sol/Terra). Argon was the first, so it keeps the bare id.
  {
    re: /\bgemini[\s-]*(\d+(?:\.\d+)?)[\s-]*(carbon|hydrogen|helium|lithium|nitrogen|oxygen|neon|krypton|xenon)\b/,
    id: (m) => `gemini-${m[1]}-${m[2]}`,
    name: (m) => `Gemini ${m[1]} ${cap(m[2])}`,
    lab: "google",
    reasoning: true,
  },
  // Some boards drop the version ("Gemini Neon"); only Gemini 4 has element tiers, so the bare tier is Gemini 4's. Google itself names
  // Helium without it ("Gemini Helium", API id `gemini-helium`, 2026-12-18); Priors keeps the family's name, Gemini 4 Helium (Adam, 2026-12-18).
  {
    re: /\bgemini[\s-]*(carbon|hydrogen|helium|neon)\b/,
    id: (m) => `gemini-4-${m[1]}`,
    name: (m) => `Gemini 4 ${cap(m[1])}`,
    lab: "google",
    reasoning: true,
  },
  { re: /\bgemini[\s-]*argon\b/, id: () => "gemini-4", name: () => "Gemini 4 Argon", lab: "google", reasoning: true },
  {
    re: /\bgemini[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `gemini-${m[1]}`,
    name: (m) => `Gemini ${m[1]}${m[1] === "4" ? " Argon" : ""}`,
    lab: "google",
    reasoning: true,
  },
  // xAI
  {
    re: /\bgrok[\s-]*build[\s-]*(\d+(?:\.\d+)?)?\b/,
    id: (m) => `grok-build${m[1] ? "-" + m[1] : ""}`,
    name: (m) => `Grok Build${m[1] ? " " + m[1] : ""}`,
    lab: "xai",
    reasoning: true,
  },
  {
    re: /\bgrok[\s-]*(\d+(?:\.\d+)?)[\s-]*(mini|fast|heavy)?\b/,
    id: (m) => `grok-${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `Grok ${m[1]}${m[2] ? " " + m[2][0].toUpperCase() + m[2].slice(1) : ""}`,
    lab: "xai",
    reasoning: true,
  },
  // DeepSeek
  {
    re: /\bdeepseek[\s-]*v?(\d+(?:\.\d+)?)[\s-]*(pro|flash|lite)[\s-]+(\d{4})\b/,
    id: (m) => `deepseek-v${m[1]}-${m[2]}-${m[3]}`,
    name: (m) => `DeepSeek V${m[1]} ${cap(m[2])} ${m[3]}`,
    lab: "deepseek",
    reasoning: true,
  },
  {
    re: /\bdeepseek[\s-]*(?:v)?(\d+(?:\.\d+)?)[\s-]*(pro|lite|flash|chat)?\b/,
    id: (m) => `deepseek-v${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `DeepSeek V${m[1]}${m[2] ? " " + m[2][0].toUpperCase() + m[2].slice(1) : ""}`,
    lab: "deepseek",
    reasoning: true,
  },
  // R1's distills are Llama and Qwen models fine-tuned on R1's outputs, not R1 at another effort.
  {
    re: /\bdeepseek[\s-]*r1(?:[\s-]+(\d{4}))?[\s-]+(?:distill[\s-]+)?(qwen|llama)[\s-]*(\d+(?:\.\d+)?)?[\s-]+(\d+(?:\.\d+)?)b\b/,
    id: (m) => `deepseek-r1${m[1] ? "-" + m[1] : ""}-distill-${m[2]}${m[3] ? "-" + m[3] : ""}-${m[4]}b`,
    name: (m) => `DeepSeek R1${m[1] ? " " + m[1] : ""} Distill ${cap(m[2])}${m[3] ? " " + m[3] : ""} ${m[4]}B`,
    lab: "deepseek",
    reasoning: true,
  },
  {
    re: /\bdeepseek[\s-]*r(\d+(?:\.\d+)?)\b/,
    id: (m) => `deepseek-r${m[1]}`,
    name: (m) => `DeepSeek R${m[1]}`,
    lab: "deepseek",
    reasoning: true,
  },
  // Alibaba
  {
    re: /\bling[\s-]*(\d+(?:\.\d+)?)[\s-]*flash(?:[\s-]+(fin|vl))?\b/,
    id: (m) => `ling-${m[1]}-flash${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `Ling ${m[1]} Flash${m[2] ? (m[2] === "vl" ? " VL" : " Fin") : ""}`,
    lab: "ant-group",
    reasoning: true,
  },
  // VL, Omni, Next and Coder Next are separate Qwen models, each with its own sizes, never sizes or efforts of the base.
  {
    re: /\bqwen[\s-]*(\d+(?:\.\d+)?)[\s-]+(coder[\s-]+next|vl|omni|next)(?:[\s-]+(\d+(?:\.\d+)?)([bt])(?:[\s-]*a(\d+)([bt]))?)?\b/,
    id: (m) =>
      `qwen-${m[1]}-${m[2].replace(/[\s-]+/, "-")}${m[3] ? `-${m[3]}${m[4]}` : ""}${m[5] ? `-a${m[5]}${m[6]}` : ""}`,
    name: (m) =>
      `Qwen ${m[1]} ${
        m[2] === "vl"
          ? "VL"
          : m[2]
              .split(/[\s-]+/)
              .map(cap)
              .join(" ")
      }${m[3] ? ` ${m[3]}${m[4].toUpperCase()}` : ""}${m[5] ? `-A${m[5]}${m[6].toUpperCase()}` : ""}`,
    lab: "alibaba",
  },
  {
    re: /\bqwen[\s-]*(\d+(?:\.\d+)?)[\s-]+(\d+(?:\.\d+)?)([bt])(?:[\s-]*a(\d+)([bt]))?\b/,
    id: (m) => `qwen-${m[1]}-${m[2]}${m[3]}${m[4] ? `-a${m[4]}${m[5]}` : ""}`,
    name: (m) => `Qwen ${m[1]} ${m[2]}${m[3].toUpperCase()}${m[4] ? `-A${m[4]}${m[5].toUpperCase()}` : ""}`,
    lab: "alibaba",
  },
  {
    re: /\bqwen[\s-]*(\d+(?:\.\d+)?)[\s-]*(max|plus|turbo|coder|flash)?\b/,
    id: (m) => `qwen-${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `Qwen ${m[1]}${m[2] ? " " + m[2][0].toUpperCase() + m[2].slice(1) : ""}`,
    lab: "alibaba",
  },
  // Moonshot
  {
    re: /\bkimi[\s-]*k(\d+(?:\.\d+)?)[\s-]*(code|flash|thinking|instruct)?\b/,
    id: (m) => `kimi-k${m[1]}${m[2] === "code" || m[2] === "flash" ? "-" + m[2] : ""}`,
    name: (m) => `Kimi K${m[1]}${m[2] === "code" || m[2] === "flash" ? " " + cap(m[2]) : ""}`,
    lab: "moonshot",
    reasoning: true,
  },
  // Mistral
  {
    re: /\bmercury[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `mercury-${m[1]}`,
    name: (m) => `Mercury ${m[1]}`,
    lab: "inception",
  },
  {
    re: /\blaguna[\s-]*(m|xs)[\s.-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `laguna-${m[1]}-${m[2]}`,
    name: (m) => `Laguna ${m[1].toUpperCase()}.${m[2]}`,
    lab: "poolside",
  },
  // Mistral 5 Nano (95B) and Mistral 5 Flash (422B) are two models, with the tier after the version. Without this both read as a bare "Mistral 5". AA's slugs write 5.0.
  {
    re: /\bmistral[\s-]*(\d+(?:\.\d+)?)[\s-]+(nano|flash)\b/,
    id: (m) => `mistral-${m[1].replace(/\.0$/, "")}-${m[2]}`,
    name: (m) => `Mistral ${m[1].replace(/\.0$/, "")} ${cap(m[2])}`,
    lab: "mistral",
    reasoning: true,
  },
  {
    re: /\b(mistral|magistral|devstral|codestral)[\s-]*(large|medium|small)?[\s-]*(\d+(?:\.\d+)?)?\b/,
    id: (m) => `${m[1]}${m[2] ? "-" + m[2] : ""}${m[3] ? "-" + m[3] : ""}`,
    name: (m) =>
      `${m[1][0].toUpperCase()}${m[1].slice(1)}${m[2] ? " " + m[2][0].toUpperCase() + m[2].slice(1) : ""}${m[3] ? " " + m[3] : ""}`,
    lab: "mistral",
  },
  // Zhipu
  {
    re: /\bglm[\s-]*(\d+(?:\.\d+)?)[\s-]*(air|flashx|flash|v)?\b/,
    id: (m) => `glm-${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) =>
      `GLM ${m[1]}${m[2] ? " " + (m[2] === "flashx" ? "FlashX" : m[2][0].toUpperCase() + m[2].slice(1)) : ""}`,
    lab: "zhipu",
    reasoning: true,
  },
  // MiniMax
  {
    re: /\bminimax[\s-]*m(\d+(?:\.\d+)?)\b/,
    id: (m) => `minimax-m${m[1]}`,
    name: (m) => `MiniMax M${m[1]}`,
    lab: "minimax",
    reasoning: true,
  },
  // Xiaomi
  {
    re: /\bmimo[\s-]*(?:v)?(\d+(?:\.\d+)?)[\s-]*(pro|flash)?\b/,
    id: (m) => `mimo-v${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `MiMo V${m[1]}${m[2] ? " " + m[2][0].toUpperCase() + m[2].slice(1) : ""}`,
    lab: "xiaomi",
    reasoning: true,
  },
  // Meta
  {
    re: /\bnemotron[\s-]*(\d+(?:\.\d+)?)[\s-]*(ultra|lightning)\b/,
    id: (m) => `nemotron-${m[1]}-${m[2]}`,
    name: (m) => `Nemotron ${m[1]} ${cap(m[2])}`,
    lab: "nvidia",
    reasoning: true,
  },
  {
    re: /\bmuse[\s-]*spark[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `muse-spark-${m[1]}`,
    name: (m) => `Muse Spark ${m[1]}`,
    lab: "meta",
    reasoning: true,
  },
  {
    re: /\bmuse[\s-]*ember[\s-]*1\.1\b/,
    id: () => "muse-ember-1.1",
    name: () => "Muse Ember 1.1",
    lab: "meta",
    reasoning: true,
  },
  // Muse Wonder's and Muse Ember's efforts are efforts: AA's "Muse Wonder (High)" and "Muse Ember (Xhigh)" were their own models, so the cost chart labeled each name twice. The ids stay as AA first made them.
  {
    re: /\bmuse[\s-]*(wonder|ember)(?:[\s-]*\d+(?:\.\d+)?)?(?:[\s-]*(full))?\b/,
    id: (m) => `aa-muse-${m[1]}${m[2] ? "-full" : ""}`,
    name: (m) => `Muse ${cap(m[1])}${m[2] ? " Full" : ""}`,
    lab: "meta",
    reasoning: true,
  },
  // A generation number is a new model, never noise: "Inkling 2 Small" (594B) is not the original 975B Inkling.
  // So is a size: every "Inkling 2" Priors had was Inkling 2 Mini, read without its last word.
  {
    re: /\binkling(?:[\s-]*(\d+(?:\.\d+)?))?(?:[\s-]*(small|mini))?\b/,
    id: (m) => `inkling${m[1] ? "-" + m[1] : ""}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `Inkling${m[1] ? " " + m[1] : ""}${m[2] ? " " + cap(m[2]) : ""}`,
    lab: "thinking-machines",
    reasoning: true,
  },
  // The id is the one AA's listing made first. A later Ergo is another model.
  {
    re: /\bergo(?![\s-]*(?:\d{2}|[02-9]|1\.[1-9]))(?:[\s-]*1(?:\.0)?)?\b/,
    id: () => "aa-amazon-ergo",
    name: () => "Amazon Ergo",
    lab: "amazon",
    reasoning: true,
  },
  {
    re: /\bhy[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `hy-${m[1]}`,
    name: (m) => `Hy${m[1]}`,
    lab: "tencent",
    reasoning: true,
  },
  {
    re: /\bcomposer[\s-]*(\d+(?:\.\d+)?)\b/,
    id: (m) => `composer-${m[1]}`,
    name: (m) => `Composer ${m[1]}`,
    lab: "cursor",
  },
  // Cognition's own SWE models (FrontierCode / FrontierSWE leaderboards)
  // A Flash is its own model on different weights (SWE-2 Flash is built on Inkling Small), never an effort or speed of the base.
  {
    re: /\bswe[\s-]*(\d+(?:\.\d+)?)(?:[\s-]+(flash))?\b/,
    id: (m) => `swe-${m[1]}${m[2] ? "-flash" : ""}`,
    name: (m) => `SWE ${m[1]}${m[2] ? " Flash" : ""}`,
    lab: "cognition",
    reasoning: true,
  },
  {
    re: /\bllama[\s-]*(\d+(?:\.\d+)?)[\s-]*(maverick|scout|behemoth|\d+b)?\b/,
    id: (m) => `llama-${m[1]}${m[2] ? "-" + m[2] : ""}`,
    name: (m) => `Llama ${m[1]}${m[2] ? " " + m[2][0].toUpperCase() + m[2].slice(1) : ""}`,
    lab: "meta",
  },
];

/** Exact-label overrides for things the regexes cannot infer. lowercase label -> canonical id. */
export const ALIASES: Record<string, string> = {
  // PingPong English v2 uses compact player ids. Its result pages give the full model_name.
  // Only match exact ids. The same first word also starts names of unrelated fine-tunes.
  gpt_45_preview: "gpt-4.5",
  llama31_405b_it: "llama 3.1 405b",
  llama31_70b_it: "llama 3.1 70b",
  llama31_8b_it: "llama 3.1 8b",
  llama33_70b_it: "llama 3.3 70b",
  qwen25_72b_it: "qwen 2.5 72b",
  qwen2_7b_it: "qwen 2 7b",
  mistral_large_123b_2407: "mistral large 2407",
  mistral_small_24b_2501: "mistral small 3",
  // Artificial Analysis uses the legacy "Claude <version> <tier>" ordering for pre-4.5 Anthropic models.
  "claude 3 haiku": "claude haiku 3",
  "claude 3 opus": "claude opus 3",
  "claude 3 sonnet": "claude sonnet 3",
  "claude 3.5 haiku": "claude haiku 3.5",
  "claude 3.5 sonnet june 24": "claude sonnet 3.5",
  "claude 3.7 sonnet non-reasoning": "claude sonnet 3.7",
  "claude 3.7 sonnet reasoning": "claude sonnet 3.7",
  "claude 4 opus non-reasoning": "claude opus 4",
  "claude 4 opus reasoning": "claude opus 4",
  "claude 4 sonnet non-reasoning": "claude sonnet 4",
  "claude 4 sonnet reasoning": "claude sonnet 4",
  "claude 4.1 opus non-reasoning": "claude opus 4.1",
  "claude 4.1 opus reasoning": "claude opus 4.1",
  "claude 4.5 haiku non-reasoning": "claude haiku 4.5",
  "claude 4.5 haiku reasoning": "claude haiku 4.5",
  "claude 4.5 sonnet non-reasoning": "claude sonnet 4.5",
  "claude 4.5 sonnet reasoning": "claude sonnet 4.5",
  // Arena / ARC Prize / SimpleBench / BSBench / Harbor Hub label forms (hyphenated versions like
  // "claude-opus-4-6" would otherwise match Opus 4; "Claude 4.7" on arcprize.org is Opus 4.7; SimpleBench
  // lists Fable 5 as bare "Claude Fable", dated 2026-06-10).
  "claude 3.7 sonnet thinking": "claude sonnet 3.7",
  "claude 3.7 sonnet": "claude sonnet 3.7",
  "claude 4 opus": "claude opus 4",
  "claude 4 sonnet thinking": "claude sonnet 4",
  "claude 4.1 opus": "claude opus 4.1",
  "claude 4.5 sonnet": "claude sonnet 4.5",
  "claude 4.5 opus": "claude opus 4.5",
  "claude 4.6 opus": "claude opus 4.6",
  "claude 4.6 sonnet": "claude sonnet 4.6",
  "claude 4.7 opus": "claude opus 4.7",
  "claude 4.8 opus": "claude opus 4.8",
  // MineBench writes "Gemini 3.0 Pro/Flash" for the generation-3 models.
  "gemini 3.0 pro": "gemini 3 pro",
  "gemini 3.0 flash": "gemini 3 flash",
  "claude 4.7 high": "claude opus 4.7",
  "claude 4.7 low": "claude opus 4.7",
  "claude 4.7 max": "claude opus 4.7",
  "claude 4.7 medium": "claude opus 4.7",
  "claude fable": "claude fable 5",
  "claude-3-5-haiku-20241022": "claude haiku 3.5",
  "claude-3-5-sonnet-20240620": "claude sonnet 3.5",
  "claude-3-5-sonnet-20241022": "claude sonnet 3.5",
  "claude-3-7-sonnet-20250219": "claude sonnet 3.7",
  "claude-3-7-sonnet-20250219-thinking-32k": "claude sonnet 3.7",
  "claude-3-haiku": "claude haiku 3",
  "claude-3-haiku-20240307": "claude haiku 3",
  "claude-3-opus-20240229": "claude opus 3",
  "claude-3-sonnet-20240229": "claude sonnet 3",
  "claude-3.5-haiku": "claude haiku 3.5",
  "claude-3.7-sonnet thinking": "claude sonnet 3.7",
  "claude-3.7-sonnet": "claude sonnet 3.7",
  "claude-haiku-4-5-20251001": "claude haiku 4.5",
  "claude-opus-4-1-20250805": "claude opus 4.1",
  "claude-opus-4-1-20250805-thinking-16k": "claude opus 4.1",
  "claude-opus-4-1-search": "claude opus 4.1",
  "claude-opus-4-5-20251101": "claude opus 4.5",
  "claude-opus-4-5-20251101-high-32k": "claude opus 4.5",
  "claude-opus-4-5-search": "claude opus 4.5",
  "claude-opus-4-6": "claude opus 4.6",
  "claude-opus-4-6-high": "claude opus 4.6",
  "claude-opus-4-6-search": "claude opus 4.6",
  "claude-opus-4-7": "claude opus 4.7",
  "claude-opus-4-7-high": "claude opus 4.7",
  "claude-opus-4-8": "claude opus 4.8",
  "claude-opus-4-8-high": "claude opus 4.8",
  "claude-sonnet-4-5-20250929": "claude sonnet 4.5",
  "claude-sonnet-4-5-20250929-high-32k": "claude sonnet 4.5",
  "claude-sonnet-4-5-search": "claude sonnet 4.5",
  "claude-sonnet-4-6": "claude sonnet 4.6",
  "claude-sonnet-4-6-search": "claude sonnet 4.6",
  // prinzbench's table writes Qwen3-Max as "qwen-q3-max"; its notes call the same run qwen3-max.
  "qwen-q3-max": "qwen3 max",
};

/** Exact public catalog and benchmark labels with known model identities. */
const VALS_PUBLISHED_MODELS: Record<string, { id: string; name: string; lab: string; reasoning: boolean }> = {
  // VisitBench's name for it; Artificial Analysis lists it as LingSante-3.1-flash.
  "lingsante 3.1 flash": {
    id: "aa-lingsante-3-1-flash",
    name: "LingSante-3.1-flash",
    lab: "ant-group",
    reasoning: true,
  },
  // RWE-Bench, GameFeel and Benchmark Heaven name it this way; Artificial Analysis already lists it under this id.
  "nemotron 3.5 super vl": {
    id: "aa-nemotron-3-5-super-vl",
    name: "Nemotron 3.5 Super VL",
    lab: "nvidia",
    reasoning: true,
  },
  "mercury 2.5": { id: "mercury-2.5", name: "Mercury 2.5", lab: "inception", reasoning: true },
  "laguna m.1": { id: "laguna-m-1", name: "Laguna M.1", lab: "poolside", reasoning: true },
  "laguna xs.2": { id: "laguna-xs-2", name: "Laguna XS.2", lab: "poolside", reasoning: true },
  "muse spark": { id: "aa-muse-spark", name: "Muse Spark", lab: "meta", reasoning: true },
  "meta-muse-spark": { id: "aa-muse-spark", name: "Muse Spark", lab: "meta", reasoning: true }, // prinzbench
  "muse spark open": { id: "aa-muse-spark-open", name: "Muse Spark Open", lab: "meta", reasoning: true },
  "muse wonder": { id: "aa-muse-wonder", name: "Muse Wonder", lab: "meta", reasoning: true },
  "muse wonder 1.0": { id: "aa-muse-wonder", name: "Muse Wonder", lab: "meta", reasoning: true },
  "muse wonder full": { id: "aa-muse-wonder-full", name: "Muse Wonder Full", lab: "meta", reasoning: true },
  "ember 1.1": { id: "muse-ember-1.1", name: "Muse Ember 1.1", lab: "meta", reasoning: true },
  // Vals lists Meta's models without the brand ("meta/muse-wonder-full" shows as "Wonder Full").
  wonder: { id: "aa-muse-wonder", name: "Muse Wonder", lab: "meta", reasoning: true },
  "wonder full": { id: "aa-muse-wonder-full", name: "Muse Wonder Full", lab: "meta", reasoning: true },
  "claude 3.7 sonnet nonthinking": { id: "claude-sonnet-3.7", name: "Sonnet 3.7", lab: "anthropic", reasoning: true },
  "claude 3.5 haiku latest": { id: "claude-haiku-3.5", name: "Haiku 3.5", lab: "anthropic", reasoning: true },
  "command a": { id: "aa-command-a", name: "Command A", lab: "cohere", reasoning: true },
  "command a+": { id: "aa-command-a-plus", name: "Command A+", lab: "cohere", reasoning: true },
  "command a plus": { id: "aa-command-a-plus", name: "Command A+", lab: "cohere", reasoning: true },
  "command r": { id: "aa-command-r-03-2024", name: "Command-R (Mar '24)", lab: "cohere", reasoning: true },
  "command r+": { id: "aa-command-r-plus-04-2024", name: "Command-R+ (Apr '24)", lab: "cohere", reasoning: true },
  "jamba 1.5 large": { id: "aa-jamba-1-5-large", name: "Jamba 1.5 Large", lab: "ai21", reasoning: true },
  "jamba 1.5 mini": { id: "aa-jamba-1-5-mini", name: "Jamba 1.5 Mini", lab: "ai21", reasoning: true },
  "jamba 1.6 large": { id: "aa-jamba-1-6-large", name: "Jamba 1.6 Large", lab: "ai21", reasoning: true },
  "jamba 1.6 mini": { id: "aa-jamba-1-6-mini", name: "Jamba 1.6 Mini", lab: "ai21", reasoning: true },
  "gemma 2 9b": { id: "gemma-2-9b", name: "Gemma 2 9B", lab: "google", reasoning: true },
  "gemma 2 27b": { id: "gemma-2-27b", name: "Gemma 2 27B", lab: "google", reasoning: true },
  "mixtral 8x7b": { id: "aa-mixtral-8x7b-instruct", name: "Mixtral 8x7B Instruct", lab: "mistral", reasoning: true },
  alephprover: { id: "alephprover", name: "AlephProver", lab: "other", reasoning: false },
  aristotle: { id: "aristotle", name: "Aristotle", lab: "other", reasoning: false },
};

export interface Normalized {
  ok: true;
  /** From `model-labels.ts`, for a model no source dates yet. */
  releaseDate?: string;
  modelId: string;
  modelName: string;
  labId: string;
  effort?: Effort;
  reasoningFamily: boolean;
  cleaned: string;
}
export interface Unknown {
  ok: false;
  cleaned: string;
}

const NOISE =
  /\b(preview|latest|exp|experimental|chat|instruct|thinking|adaptive|reasoning|effort|reason|think|non[\s-]*thinking|no[\s-]*thinking|api|openrouter|via|by|new|beta|\d{4}-\d{2}-\d{2}|\d{8}|\d{4}-\d{2})\b/g;
const PROVIDER_PREFIX =
  /^(anthropic|openai|google|meta|meta-llama|xai|x-ai|deepseek|deepseek-ai|alibaba|qwen|moonshotai|moonshot|mistralai|mistral|zhipu|z-ai|thudm|minimax|minimaxai|xiaomi|cognition)\s*[/:]\s*/;

export function cleanLabel(label: string): string {
  return label
    .replace(/\([^)]*\bbased\s+on\b[^)]*\)|\[[^\]]*\bbased\s+on\b[^\]]*\]/gi, " ")
    .toLowerCase()
    .replace(PROVIDER_PREFIX, "")
    .replace(/(\d)_(\d)(?!\d)/g, "$1.$2") // "gemini_2_5_pro" -> "gemini 2.5 pro"
    .replace(/[_/]+/g, " ")
    .replace(/\((.*?)\)|\[(.*?)\]/g, " $1$2 ") // keep bracket contents as words
    .replace(/([a-z\d])\+(?![a-z\d])/g, "$1 plus") // "Command A+" is not Command A
    .replace(/[^\w\s.-]/g, " ")
    .replace(/(\d)-(\d)(?!\d{3}|\d*[bk]\b)/g, "$1.$2") // "opus-4-6" -> "opus-4.6" (but keep 120b, 32k and dates: "grok-4-0709", "gpt-5-2025-08-07")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractEffort(label: string): Effort | undefined {
  const l = label.toLowerCase();
  // bracketed or trailing effort words, longest first
  const keys = Object.keys(EFFORT_WORDS).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    const re = new RegExp(
      `(?:^|[\\s\\[(:-])${k.replace(/[-\s]/g, "[\\s-]")}(?:[\\s\\]),]|$|[\\s-]*(?:effort|reasoning|thinking))`,
      "i",
    );
    if (re.test(l)) return EFFORT_WORDS[k];
  }
  return undefined;
}

/** The checkpoint a DeepSeek model launched as keeps the bare id; later checkpoints carry their MMDD (`deepseek-v4.1-flash-1017`). */
const FIRST_CHECKPOINT: Record<string, string> = { "deepseek-v4.1-flash": "0910" };

/**
 * A DeepSeek label dated in full ("deepseek-v4.1-flash-20261017", "deepseek-v4-pro (high, 20260813)", "deepseek-v4.1-flash-2026-09-10-high")
 * names a checkpoint. Without this the date goes as noise and every checkpoint lands on the bare model, or "2026" reads as a revision.
 */
function deepseekCheckpoint(cleaned: string): { modelId: string; modelName: string } | undefined {
  const m = cleaned.match(
    /\bdeepseek[\s-]*v?(\d+(?:\.\d+)?)[\s-]*(pro|flash|lite)\b(?:[\s-]+(?:none|minimal|low|medium|high|xhigh|max))?[\s,.-]+20\d{2}[.-]?(\d{2})[.-]?(\d{2})\b/,
  );
  if (!m) return undefined;
  const base = `deepseek-v${m[1]}-${m[2]}`,
    mmdd = m[3] + m[4],
    name = `DeepSeek V${m[1]} ${cap(m[2])}`;
  return FIRST_CHECKPOINT[base] === mmdd
    ? { modelId: base, modelName: name }
    : { modelId: `${base}-${mmdd}`, modelName: `${name} ${mmdd}` };
}

/** A label without a trailing effort, so "Beam 1.0 (XHigh)" finds "Beam 1.0". */
const withoutEffort = (cleaned: string) =>
  cleaned.replace(
    /[\s-]+(?:none|minimal|low|medium|high|xhigh|extra[\s-]high|max|persistent)(?:[\s-]+(?:effort|reasoning))?$/,
    "",
  );
const LABELED = new Map<string, LabeledModel>();
for (const m of LABELED_MODELS)
  for (const l of m.labels)
    for (const key of [l.toLowerCase().trim(), cleanLabel(l), withoutEffort(cleanLabel(l))]) LABELED.set(key, m);

export function normalizeLabel(label: string, effortHint?: string): Normalized | Unknown {
  const effort = (effortHint && EFFORT_WORDS[effortHint.toLowerCase().trim()]) || extractEffort(label);
  let cleaned = cleanLabel(label);
  const listed = LABELED.get(label.toLowerCase().trim()) ?? LABELED.get(cleaned) ?? LABELED.get(withoutEffort(cleaned));
  if (listed)
    return {
      ok: true,
      modelId: listed.id,
      modelName: listed.name,
      labId: listed.lab,
      effort,
      reasoningFamily: listed.reasoning,
      cleaned,
      ...(listed.releaseDate ? { releaseDate: listed.releaseDate } : {}),
    };
  // Claude 3.5 Sonnet is two models: June 2024's, and October's upgrade under the same name (Sonnet 3.6 here). Without a date it could be either, so it stays unknown.
  if (/\bclaude[\s-]*3\.5[\s-]*sonnet\b/.test(cleaned) && !ALIASES[cleaned]) {
    const october = /\b(20241022|v2|latest|oct(?:ober)?(?:[\s-]+(?:20)?24)?)\b/.test(cleaned),
      june = /\b(20240620|june(?:[\s-]+(?:20)?24)?)\b/.test(cleaned);
    if (october !== june)
      return {
        ok: true,
        modelId: october ? "claude-sonnet-3.6" : "claude-sonnet-3.5",
        modelName: october ? "Sonnet 3.6" : "Sonnet 3.5",
        labId: "anthropic",
        effort,
        reasoningFamily: true,
        cleaned,
      };
    return { ok: false, cleaned };
  }
  // The same October model in the other word order ("Claude Sonnet 3.5 v2"). The mark must follow the version: an agent's own "v2.1" can stand elsewhere in the label.
  if (/\bsonnet[\s-]*3\.5[\s-]*(?:20241022|v2|latest|oct(?:ober)?)\b/.test(cleaned))
    return {
      ok: true,
      modelId: "claude-sonnet-3.6",
      modelName: "Sonnet 3.6",
      labId: "anthropic",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  // GPT-5.1-Codex-Max is its own model, so "max" is part of the name; "GPT-5.1 Codex (max)" is an effort, told apart by the brackets of the label as written.
  const codexMax = /\bgpt[\s_-]*5[._-]1[\s_-]*codex[\s_-]*max(?![a-z])(.*)$/i.exec(label);
  if (codexMax)
    return {
      ok: true,
      modelId: "gpt-5.1-codex-max",
      modelName: "GPT-5.1 Codex Max",
      labId: "openai",
      effort: extractEffort(effortHint ?? "") ?? extractEffort(codexMax[1]),
      reasoningFamily: true,
      cleaned,
    };
  const valsModel = VALS_PUBLISHED_MODELS[label.toLowerCase().trim()] ?? VALS_PUBLISHED_MODELS[cleaned];
  if (valsModel)
    return {
      ok: true,
      modelId: valsModel.id,
      modelName: valsModel.name,
      labId: valsModel.lab,
      effort,
      reasoningFamily: valsModel.reasoning,
      cleaned,
    };
  // Hy4 preview and final Hy4 are different models, with different weights and scores, so "preview" is not noise here.
  if (/\bhy[\s-]*4[\s-]*preview\b/.test(cleaned))
    return {
      ok: true,
      modelId: "hy-4-preview",
      modelName: "Hy4 preview",
      labId: "tencent",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  // Hy4 Flash (2026-11-16) is Tencent's cheaper, smaller Hy4, not Hy4 with a speed setting, so "flash" is not noise here either.
  // Hy4.1 Flash (2026-12-24) is its update; there is no larger Hy4.1.
  const hyFlash = cleaned.match(/\b(?:hy|hunyuan)[\s-]*(4(?:\.\d+)?)[\s-]*flash\b/);
  if (hyFlash)
    return {
      ok: true,
      modelId: `hy-${hyFlash[1]}-flash`,
      modelName: `Hy${hyFlash[1]} Flash`,
      labId: "tencent",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  // o1-preview (Sept 2024) and o1 (Dec 2024) are different models with different scores, so "preview" is not noise here either.
  // Kimi K2 Thinking is its own release (Nov 2025), not K2 in a thinking mode; "thinking" is stripped as noise below, so it is caught here.
  if (/\bkimi[\s-]*k2[\s-]*thinking\b/.test(cleaned))
    return {
      ok: true,
      modelId: "kimi-k2-thinking",
      modelName: "Kimi K2 Thinking",
      labId: "moonshot",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  if (/\bo1[\s-]*preview\b/.test(cleaned))
    return {
      ok: true,
      modelId: "o1-preview",
      modelName: "o1-preview",
      labId: "openai",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  // StepFun's Step 5 Preview keeps the id Artificial Analysis gave it, so other boards join AA's rows.
  if (/\bstep[\s-]*5[\s-]*preview\b/.test(cleaned))
    return {
      ok: true,
      modelId: "aa-step-5",
      modelName: "Step 5 Preview",
      labId: "stepfun",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  // Not one released model, so never filed under one. A router ("gpt-6-auto (astra+luna)") sends each task to Astra or Luna: without this it read as a
  // bare GPT-6. An "Early" build ("Qwen-4-27B-Early") is an unreleased checkpoint: without this it took the id the release will get, and its scores with it.
  if (
    /\bgpt[\s-]*\d+(?:\.\d+)?[\s-]*auto\b(?![\s-]*(?:reasoning|thinking|effort))/.test(cleaned) ||
    /\bearly\b/.test(cleaned)
  )
    return { ok: false, cleaned };
  // Deep Think is its own mode with its own scores and price; "think" is noise everywhere else, so without this ARC's
  // "Gemini 3 Deep Think (2/26)" (84.6% on ARC-AGI-2) landed on plain Gemini 3. Its preview is a separate run.
  const deep = cleaned.match(/\bgemini[\s-]*(\d+(?:\.\d+)?)(?:[\s-]*pro)?[\s-]*deep[\s-]*think(?:[\s-]*(preview))?\b/);
  if (deep)
    return {
      ok: true,
      modelId: `gemini-${deep[1]}-deep-think${deep[2] ? "-preview" : ""}`,
      modelName: `Gemini ${deep[1]} Deep Think${deep[2] ? " Preview" : ""}`,
      labId: "google",
      effort,
      reasoningFamily: true,
      cleaned,
    };
  const checkpoint = deepseekCheckpoint(cleaned);
  if (checkpoint) return { ok: true, ...checkpoint, labId: "deepseek", effort, reasoningFamily: true, cleaned };
  // A thinking budget in tokens ("claude-3-7-sonnet_thinking_1024") is a setting, never a version: once "thinking" goes as noise, "sonnet 1024" would read as Sonnet 1024.
  cleaned = cleaned.replace(/\bthinking[\s-]+\d+k?\b/g, "thinking");
  const alias = ALIASES[cleaned] ?? ALIASES[label.toLowerCase().trim()];
  const stripped = cleaned.replace(NOISE, " ").replace(/\s+/g, " ").trim();
  cleaned = stripped;
  const target = alias ?? stripped;
  const effortRe = new RegExp(`\\b(${Object.keys(EFFORT_WORDS).join("|")})\\b`, "i");
  for (const f of FAMILIES) {
    const m = target.match(f.re);
    if (m) {
      // if the family pattern consumed the effort word (e.g. "Qwen 3.7 Max"), it's a tier, not an effort
      const consumedEffort = effortRe.test(m[0]);
      return {
        ok: true,
        modelId: f.id(m),
        modelName: f.name(m),
        labId: f.lab,
        effort: consumedEffort
          ? effortHint
            ? extractEffort(effortHint)
            : extractEffort(target.slice((m.index ?? 0) + m[0].length))
          : effort,
        reasoningFamily: !!f.reasoning,
        cleaned,
      };
    }
  }
  return { ok: false, cleaned };
}

export function variantId(modelId: string, effort: Effort) {
  return `${modelId}@${effort}`;
}

// Persistent is opt-in. A provider-specific label on another board (e.g. "max")
// cannot establish a native thinking level for a board that omits it.
// https://docs.cloud.google.com/gemini/platform/models/gemini/choosing-a-model
// Only the tiers below override the general order.
const GENERAL: Effort[] = EFFORT_ORDER.filter((e) => e !== "persistent");
const GEMINI_HIGH: Effort[] = ["low", "medium", "high"];
const GEMINI_XHIGH: Effort[] = [...GEMINI_HIGH, "xhigh"];
const inferenceLevels = new Map<string, Effort[]>([
  ["gemini-4", GEMINI_HIGH],
  ["gemini-4-carbon", GEMINI_HIGH],
  ["gemini-4-neon", GEMINI_XHIGH],
  ["gemini-4-hydrogen", GEMINI_XHIGH],
  ["gemini-4-helium", ["minimal", ...GEMINI_XHIGH]],
]);

export function inferredEffort(
  modelId: string,
  seen?: ReadonlySet<Effort>,
  occupied?: (id: string) => boolean,
): Effort {
  const levels = inferenceLevels.get(modelId);
  // A separate bare run (e.g. Dubesor Argon) must not overwrite an explicit score.
  // Imports can list the explicit run later, before it joins the snapshot.
  const order = levels ?? GENERAL;
  for (let i = order.length - 1; i >= 0; i--) {
    const level = order[i];
    if (levels && occupied?.(variantId(modelId, level))) return "default";
    if (seen?.has(level)) return level;
  }
  return "default";
}
