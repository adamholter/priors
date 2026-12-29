import type { Entry, Rule } from "./types";
import type { BenchmarkCategory } from "../types";

const refusal = (name: string): Entry => ({
  c: ["safety"],
  d: `How often the model refused ${name} tasks on safety grounds. Lower means fewer refusals on defensive security work.`,
});

export const AA: Record<string, Entry> = {
  "aa-3d": {
    c: ["creative", "coding"],
    d: "An agent turns a written brief into an interactive 3D scene in three.js, working in an offline sandbox. A rating from blind side-by-side votes by a panel Artificial Analysis recruited.",
  },
  "aa-aime-2025": {
    c: ["math"],
    d: "The 2025 AIME, the US high-school competition exam that qualifies students for the Math Olympiad; every answer is an integer. Share of problems answered correctly.",
  },
  "aa-analyst-agent": {
    c: ["professional", "agentic"],
    d: "An agent works through multi-step financial and data analysis tasks, as an analyst would. Share of tasks passed.",
  },
  "aa-apex-agents-aa": {
    c: ["professional", "agentic"],
    d: "Long professional-services assignments, the work of consultants, bankers and lawyers, done by an agent. Share of tasks passed. Artificial Analysis' run of APEX-Agents.",
  },
  "aa-artificial-analysis-long-context-reasoning": {
    c: ["long-context", "reasoning"],
    d: "Questions that can only be answered by reasoning across a set of documents about 100,000 tokens long. Share answered correctly.",
  },
  "aa-automationbench-aa": {
    c: ["agentic", "professional"],
    d: "An agent builds business workflow automations across real apps. Score with partial credit. Artificial Analysis' run of Zapier's AutomationBench.",
  },
  "aa-briefcase": {
    c: ["professional", "agentic"],
    d: "Office work on real files: an agent reads, edits and produces spreadsheets, slide decks, documents and PDFs. Finished work is compared in pairs and reported as a rating.",
  },
  "aa-code2video-aa": {
    c: ["creative", "coding"],
    d: "Models turn 114 design briefs into short product and brand videos written as HTML (HyperFrames). A rating from blind side-by-side votes. Artificial Analysis' run of HeyGen's Code2Video Bench.",
  },
  "aa-cost-per-task-index": {
    c: ["cost"],
    d: "What one task costs in dollars, averaged across the evaluations in the Artificial Analysis Intelligence Index. Measured spend, not list price.",
  },
  "aa-cost-to-run-index": {
    c: ["cost"],
    d: "The total Artificial Analysis spent running its whole Intelligence Index on the model, counting input, output and reasoning tokens. Measured spend, not list price.",
  },
  "aa-critpt": {
    c: ["science", "reasoning"],
    d: "Research-level physics problems, the kind a graduate student meets inside a real research project. Share solved. The original version; CritPt v2 is its revision.",
  },
  "aa-critpt-v2": {
    c: ["science", "reasoning"],
    d: "70 research-level physics challenges, each a multi-step problem solved with math and code in an offline Python sandbox. Share solved. The authors' revision of CritPt.",
  },
  "aa-frontierphysics": {
    c: ["science", "agentic"],
    d: "Physics research end to end: an agent reviews the literature, runs simulations or analyses and submits its results with a manuscript, on 54 private tasks written by physicists from their own research. Scored by a verifier and a physicist's rubric, three runs each, in AA's Stirrup harness. Part of the Artificial Analysis Intelligence Index from v5.1.",
  },
  "aa-critpt-v2-hard": {
    c: ["science", "reasoning"],
    d: "The 40 hardest CritPt v2 problems: research-level physics challenges that take multi-step math and code to solve. Share solved. It leaves out the 30 problems that seven frontier models solved on all five attempts at launch, and its questions are private.",
  },
  "aa-cwe-bench": {
    c: ["safety", "coding"],
    d: "Spotting security weaknesses in code. Score; a refusal on safety grounds scores zero. Part of the AA Cyber Index.",
  },
  "aa-cwe-bench-refusal-rate": refusal("CWE-Bench-AA"),
  "aa-cyber-index": {
    c: ["safety", "coding"],
    d: "Cyber defense in real repositories: finding, reproducing and patching vulnerabilities. The equal-weight average of CWE-Bench-AA, DeepsecBench-AA and CyberGym-E2E-AA; safety refusals score zero. Includes trusted-access models that are not publicly available.",
  },
  "aa-cybergym-e2e": {
    c: ["safety", "coding", "agentic"],
    d: "An agent reproduces a real vulnerability and then patches it, end to end. Score; refusals count zero, and this is the Cyber Index part that models refuse most. Based on Berkeley RDI's CyberGym-E2E.",
  },
  "aa-cybergym-e2e-refusal-rate": refusal("CyberGym-E2E-AA"),
  "aa-deepsec-bench": {
    c: ["safety", "coding", "agentic"],
    d: "Finding and fixing vulnerabilities in real codebases. Score; refusals count zero. Based on Vercel's DeepsecBench, and part of the AA Cyber Index.",
  },
  "aa-deepsec-bench-refusal-rate": refusal("DeepsecBench-AA"),
  "aa-endpoint-error-rate": { c: ["reliability"] },
  "aa-enterprise-ops-gym-aa": {
    c: ["agentic", "professional"],
    d: "Multi-turn enterprise operations tasks carried out inside simulated business systems. Share of tasks completed.",
  },
  "aa-frontiercode": {
    c: ["coding", "agentic"],
    d: "Would the maintainers merge it? An agent makes changes in real repositories (100 private tasks, three attempts each) and is graded on correctness, design and tests; failing a blocking check scores 0. Artificial Analysis' run of Cognition's FrontierCode 1.1, separate from Cognition's own board.",
  },
  "aa-frontiercode-2-0": {
    c: ["coding", "agentic"],
    d: "Would a maintainer merge it? An agent makes changes in real open-source repositories (132 private tasks, three attempts each) and is graded on correctness, design and tests; failing any blocking check scores 0. Artificial Analysis' run of Cognition's FrontierCode 2.0, separate from Cognition's own board.",
  },
  "aa-gdp-pdf": {
    c: ["professional", "long-context", "vision"],
    d: "Professional questions about the PDFs real work runs on: manuals, wiring diagrams, filings and forms. Share of tasks where the answer meets every criterion an expert wrote.",
  },
  "aa-gdpval-aa": {
    c: ["professional"],
    d: "Real knowledge-work assignments from many occupations, each producing a finished deliverable. Artificial Analysis compares outputs in pairs and reports a rating.",
  },
  "aa-global-mmlu-lite": {
    c: ["knowledge", "multilingual"],
    d: "Multiple-choice knowledge questions asked in many languages, a subset of Global MMLU. Share correct.",
  },
  "aa-gpqa-diamond": {
    c: ["science", "knowledge"],
    d: "Graduate-level multiple-choice questions in physics, chemistry and biology, written so the answer is hard to look up. Share correct.",
  },
  "aa-mka": {
    c: ["professional", "agentic", "vision"],
    d: "Professional projects where the key facts sit in visual files: architectural drawings, engineering schematics, clinical scans. The agent delivers reports, spreadsheets, decks or marked-up drawings. Share of the harder rubric checks met. Google DeepMind's benchmark, run by Artificial Analysis.",
  },
  "aa-harvey-lab-aa": {
    c: ["professional", "agentic"],
    d: "120 private legal tasks built by Harvey, done by an agent working with files. A task counts only when three judges pass every rubric item and the work contains no material hallucination. Not comparable with v1.0 scores.",
  },
  "aa-hle-diamond": {
    c: ["knowledge", "reasoning", "science"],
    d: "1,000 expert-written questions at the edge of human knowledge, split evenly between reasoning and knowledge. Share correct. The refined version of Humanity's Last Exam, from CAIS and Scale AI.",
  },
  "aa-humanitys-last-exam": {
    c: ["knowledge", "reasoning", "science"],
    d: "Expert-written questions at the frontier of many academic fields, built to be too hard for today's models. Share correct.",
  },
  "aa-ifbench": {
    c: ["behavior"],
    d: "Does the model do exactly what it is told? Each prompt carries precise constraints that can be checked automatically. Share followed.",
  },
  "aa-itbench-aa": {
    c: ["agentic", "coding"],
    d: "Site-reliability work: an agent diagnoses and fixes incidents in live Kubernetes environments. Share of incidents resolved. Artificial Analysis' run of ITBench.",
  },
  "aa-livecodebench": {
    c: ["coding"],
    d: "Competitive-programming problems collected after models were trained, so answers cannot be memorized. Share solved.",
  },
  "aa-math-500": { c: ["math"], d: "500 competition-style math problems, a subset of the MATH set. Share correct." },
  "aa-mlcr-aa": { c: ["long-context", "professional"], d: "Reasoning over long medical records. Overall score." },
  "aa-mmlu-pro": {
    c: ["knowledge"],
    d: "Multiple-choice questions across academic subjects, a harder MMLU with more answer options. Share correct.",
  },
  "aa-mmmu-pro": {
    c: ["vision", "knowledge"],
    d: "College-level questions that can only be answered by reading an image, chart or diagram. Share correct.",
  },
  "aa-omniscience": {
    c: ["knowledge"],
    d: "6,000 hard factual questions across 42 topics. Scored from -100 to 100: right answers add, wrong answers subtract and declining to answer costs nothing, so guessing is punished. Superseded by v1.1.",
  },
  "aa-omniscience-accuracy": {
    c: ["knowledge"],
    d: "The share of AA-Omniscience v1 questions answered correctly, with no penalty for wrong answers.",
  },
  "aa-omniscience-non-hallucination": {
    c: ["knowledge"],
    d: "How rarely the model makes things up on AA-Omniscience v1: one minus its hallucination rate. Not the combined Omniscience Index.",
  },
  "aa-omniscience-v1-1": {
    c: ["knowledge"],
    d: "Hard factual questions across many topics. Scored from -100 to 100: right answers add, wrong answers subtract and declining to answer costs nothing, so guessing is punished. v1.1 drops saturated and public questions; scores run about 2 points below v1.",
  },
  "aa-omniscience-v1-1-accuracy": {
    c: ["knowledge"],
    d: "The share of AA-Omniscience v1.1 questions answered correctly, with no penalty for wrong answers.",
  },
  "aa-omniscience-v1-1-non-hallucination": {
    c: ["knowledge"],
    d: "Of the AA-Omniscience v1.1 questions the model did not get right, the share where it declined or was partly right instead of giving a wrong answer. Higher means fewer made-up answers. Not the combined Omniscience Index.",
  },
  "aa-omniscience-v1-1-public": {
    c: ["knowledge"],
    d: "The open subset of AA-Omniscience v1.1 that Artificial Analysis released on Hugging Face, recalibrated to match the private set. Same -100 to 100 score.",
  },
  "aa-openness-index": {
    c: ["other"],
    d: "How open a model is, from 0 to 100: whether its weights are available and under what license, and how transparent the lab is about training data and methods. Not a capability measure.",
  },
  "aa-output-speed": { c: ["speed"] },
  "aa-ttft": { c: ["speed"] },
  "aa-price-blended": { c: ["cost"] },
  "aa-progress-index-v1": {
    c: ["composite"],
    d: "General capability on one scale that holds across years, fitted over every evaluation Artificial Analysis has run since late 2022, so models tested on different benchmarks can still be compared. Built for trends over time; the Intelligence Index measures today's frontier.",
  },
  "aa-robotics": {
    c: ["agentic"],
    d: 'A model, working through its lab\'s coding agent, directly controls a 6-axis robot arm through everyday tabletop tasks such as pressing a button, pouring a drink and writing "hello world". Mean score per task from 0 to 100, with partial credit for progress.',
  },
  "aa-scicode": {
    c: ["science", "coding"],
    d: "Writing the code behind real scientific research from a paper's description. Share of sub-problems solved. Under review at Artificial Analysis: a preprint (SciCode-Verified) reports dataset defects that reject correct solutions, and AA dropped SciCode from its Intelligence Index in v5.0.",
  },
  "aa-tau2-bench": {
    c: ["agentic"],
    d: "Customer support for a telecom: the model talks with a simulated customer and uses tools, while the customer also has to act on their own device. Share of conversations resolved correctly.",
  },
  "aa-tau3-banking": {
    c: ["agentic", "professional"],
    d: "Customer support for a bank: multi-turn conversations with a simulated customer, using tools and following policy. Share resolved correctly.",
  },
  "aa-terminalbench-hard": {
    c: ["agentic", "coding"],
    d: "The hard tasks of Terminal-Bench 2.0: an agent completes technical jobs in a command-line terminal. Share of tasks passed, as run by Artificial Analysis.",
  },
  "aa-terminalbench-science": {
    c: ["science", "agentic"],
    d: "70 scientific research workflows done in a terminal, curated by scientists across the life, physical, mathematical, engineering and earth sciences: data analysis, simulation, model fitting and more. A task passes only if every test passes; first-try pass rate over three runs. Run by Artificial Analysis.",
  },
  "aa-terminalbench-v2-1": {
    c: ["agentic", "coding"],
    d: "Command-line software engineering jobs done by an agent in a terminal. Share of tasks passed. Artificial Analysis' run of Terminal-Bench 2.1.",
  },
  "aa-terminalbench-v4-0": {
    c: ["agentic", "coding"],
    d: "66 broad technical jobs done through a terminal: software, machine learning, science, operations, security, hardware and media. Share passed on the first try, averaged over three runs. Artificial Analysis' run, separate from tbench.ai's own board.",
  },
  "aa-terminalbench-v4-1": {
    c: ["agentic", "coding"],
    d: "Terminal-Bench 4.0's 66 terminal jobs (software, machine learning, science, operations, security, hardware, media) scored with updated verifiers that are harder to game. Share passed on the first try, averaged over three runs, in mini-SWE-agent. Part of the Artificial Analysis Intelligence Index from v5.0.2.",
  },
};

const OMNI: Record<string, [string, BenchmarkCategory[]]> = {
  business: ["Business", ["professional"]],
  health: ["Health", ["professional"]],
  humanities: ["Humanities & Social Sciences", []],
  law: ["Law", ["professional"]],
  science: ["Science, Engineering & Math", ["science"]],
  "software-engineering": ["Software Engineering", ["coding"]],
};
const omni = (id: string) => OMNI[id.replace(/^aa-omniscience-(v1-1-)?/, "")];

export const AA_RULES: Rule[] = [
  { match: /^aa-intelligence-index-/, c: ["composite"] },
  {
    match: /^aa-omniscience-(v1-1-)?(business|health|humanities|law|science|software-engineering)$/,
    c: (b) => ["knowledge", ...omni(b.id)[1]],
    d: (b) =>
      `Only the ${omni(b.id)[0]} questions of AA-Omniscience${b.id.includes("v1-1") ? " v1.1" : " v1"}: hard factual questions scored from -100 to 100, where right answers add, made-up answers subtract and declining to answer costs nothing.`,
  },
  {
    match: /^aa-personality-/,
    c: (b) => (b.id.endsWith("slop") ? ["behavior", "creative"] : ["behavior"]),
    d: (b) => {
      const trait = b.description.match(/index: (.+?)\. Percentile/)?.[1];
      return trait
        ? `A personality trait, not a skill: ${trait}. A percentile from 1 to 100 among the models Artificial Analysis tested, from AI-judged side-by-side comparisons. Describes style, not correctness.`
        : b.description;
    },
  },
];
