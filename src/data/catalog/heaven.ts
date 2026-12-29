import type { Entry, Rule } from "./types";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const edition = (id: string) => {
  const m = id.match(/(\d{4})-(\d{2})$/);
  return m ? `${MONTHS[+m[2] - 1]} ${m[1]}` : "";
};
const SWE = "Fix real GitHub issues in open-source repositories.";

/** Boards read from Benchmark Heaven (`bh-` ids). */
export const HEAVEN: Record<string, Entry> = {
  "bh-aider-polyglot": {
    c: ["coding"],
    d: "225 hard coding exercises from Exercism in six programming languages; the model must edit the code correctly without help. Share completed. From Aider.",
  },
  "bh-apprenticebench-api": {
    c: ["professional", "agentic"],
    d: "100 accounts-payable tasks in a row in the Odoo business system, with less mentoring as it goes, done through the system's API. Cumulative success rate. From NeoCognition.",
  },
  "bh-apprenticebench-cua": {
    c: ["professional", "agentic", "vision"],
    d: "100 accounts-payable tasks in a row in the Odoo business system, with less mentoring as it goes, done by operating its screens like a person. Cumulative success rate. From NeoCognition.",
  },
  "bh-bu-bench-v1": {
    c: ["agentic"],
    d: "A browser agent completes 100 hand-picked web tasks: page-interaction challenges plus tasks from WebBench, Mind2Web 2, GAIA and BrowseComp. Share completed. From Browser Use.",
  },
  "bh-buzzbench": {
    c: ["creative", "behavior"],
    d: "Explaining jokes: the model explains the humor in introductions from the TV show Never Mind the Buzzcocks and predicts how the audience took them. Scored by an AI judge against human-written answers. From EQ-Bench.",
  },
  "bh-charxiv-reasoning-val-v1.0": {
    c: ["vision", "science"],
    d: "Questions about real charts from scientific papers that need combining values, trends and labels across the figure. Share of 1,000 questions correct. From Princeton.",
  },
  "bh-context-arena-mrcr-v2-8-needle": {
    c: ["long-context"],
    d: "Find and reproduce the right one of eight near-identical earlier replies hidden in a long conversation. Average score across conversation lengths from 8,000 to 128,000 tokens. From Context Arena.",
  },
  "bh-cursorbench-4.0": {
    c: ["coding", "agentic"],
    d: "Ambiguous, multi-file coding tasks taken from real Cursor sessions: editing, refactoring, investigating and following intent. Cursor's own score; it does not publish how tasks are graded.",
  },
  "bh-eq-bench-4": {
    c: ["behavior"],
    d: "Emotional and social intelligence in multi-turn role-play chats with simulated people. A rating from blind head-to-head comparisons by a panel of three AI judges. From EQ-Bench.",
  },
  "bh-eqbench-creative-writing-3": {
    c: ["creative"],
    d: "Short creative writing from prompts, judged by an AI model, with controls for vocabulary level and overused AI phrases. A rating from head-to-head comparisons. From EQ-Bench.",
  },
  "bh-eqbench-judgemark-4": {
    c: ["creative", "reasoning"],
    d: "How good is the model as a judge? It scores fixed creative-writing samples and is rated on how well its scores tell good writing from bad. From EQ-Bench.",
  },
  "bh-eqbench-longform-writing-v1.11": {
    c: ["creative", "long-context"],
    d: "The model plans and writes a novella over eight 1,000-word chapters. An AI judge scores it 0 to 100 on 14 qualities, with a penalty if the writing gets worse as it goes. From EQ-Bench.",
  },
  "bh-eqbench-slop-score": {
    c: ["creative", "behavior"],
    d: 'How much the model\'s writing reads like stock AI prose, from its overused words, "not X but Y" contrasts and repeated phrases. Lower is better. From EQ-Bench.',
  },
  "bh-gso-opt1-102": {
    c: ["coding", "agentic"],
    d: "Make real code faster: the agent gets a codebase and a performance test and must match an expert developer's optimization (102 tasks). The share where one attempt reaches at least 95% of the human speedup and stays correct. From UC Berkeley.",
  },
  "bh-hyper-tau-bench-release-v1": {
    c: ["agentic", "coding"],
    d: "A coding agent builds a working customer-service agent from realistic material: policies, transcripts, recordings and a client API. Scored by how well the agent it built then serves simulated customers on 53 held-out tasks. From Sierra.",
  },
  "bh-japanese-rp-bench-aratako": {
    c: ["creative", "multilingual"],
    d: "Role-play in Japanese: 10-turn character dialogues scored by four AI judges on eight qualities. Average score.",
  },
  "bh-japanese-rp-bench-tegnike-2": {
    c: ["creative", "multilingual"],
    d: "Role-play in Japanese, scored on staying in role, conversation quality, a stable persona and recovering from hard turns. Average of five qualities. A fork of Japanese-RP-Bench.",
  },
  "bh-long-horizon-terminal-bench-1.0": {
    c: ["agentic", "coding"],
    d: "46 long jobs in a terminal with up to 90 minutes each: building systems, migrating frameworks, playing games move by move. Average score with partial credit for real progress.",
  },
  "bh-longbench-2": {
    c: ["long-context", "reasoning"],
    d: "503 hard multiple-choice questions over very long material, from 8,000 to 2 million words: documents, code, dialogue and data. Share correct. From Tsinghua (THUDM).",
  },
  "bh-matharena-aime-2026": {
    c: ["math"],
    d: "The 30 problems of the 2026 AIME, the US high-school exam that qualifies students for the Math Olympiad; every answer is an integer. Share correct. Run by MathArena.",
  },
  "bh-matharena-apex-2025": {
    c: ["math"],
    d: "12 competition problems with final answers that the best models of mid-2025 all failed. Share correct. Biased against the four models used to pick them (Grok 4, GPT-5, Gemini 2.5 Pro, GLM 4.5). From MathArena.",
  },
  "bh-matharena-apex-shortlist-2025": {
    c: ["math"],
    d: "47 final-answer problems from 2025 competitions that at least one of two reference models got wrong. Share correct. From MathArena.",
  },
  "bh-matharena-usamo-2026": {
    c: ["math"],
    d: "The six proof problems of the 2026 USA Mathematical Olympiad. Each proof is graded 0 to 7 by AI judges against a rubric built from the official solution; the value is the average score. Run by MathArena.",
  },
  "bh-mazur-creative-story-writing": {
    c: ["creative"],
    d: "Short stories written to the same detailed creative briefs, compared in pairs by AI judges. A relative score, where zero is near the middle of the field. From Lech Mazur.",
  },
  "bh-mazur-divergent-thinking": {
    c: ["creative", "reasoning"],
    d: "A creativity test: produce 25 words as different as possible from each other and from 50 seed words, under starting-letter rules. Scored 0 to 10 by AI judges on how far apart the words are. From Lech Mazur.",
  },
  "bh-mazur-elimination-game": {
    c: ["games", "behavior"],
    d: "A social survival game: eight models talk, form alliances and vote each other out. A skill rating from final placings across many games. From Lech Mazur.",
  },
  "bh-mcp-atlas": {
    c: ["agentic"],
    d: "Multi-step work across real tool servers (MCP): find the right tool in a crowded menu, call it correctly, recover from errors and give an accurate final answer. Share of 1,000 tasks passed. From Scale AI.",
  },
  "bh-mcpmark-verified": {
    c: ["agentic"],
    d: "Realistic multi-step tasks through tool servers for Notion, GitHub, files, a database and a browser, each checked by a script. Share of the 127 verified tasks passed in one run.",
  },
  "bh-mls-bench-lite-30-tasks": {
    c: ["science", "coding", "agentic"],
    d: "Machine-learning research: starting from strong baselines, the agent must invent one change, such as a new loss or optimizer, whose gain holds up across settings and datasets. Average normalized score over 30 tasks, with 5 hours to explore.",
  },
  "bh-mmmu": {
    c: ["vision", "knowledge"],
    d: "11,500 college-level questions across 30 subjects that need reading an image: diagrams, charts, maps, music sheets and more. Share correct.",
  },
  "bh-pingpong-english-2": {
    c: ["creative"],
    d: "Role-play: AI interrogators play users in multi-turn character chats, and AI judges rate how in-character, entertaining and fluent the model is. Average of the three. From Ilya Gusev.",
  },
  "bh-react-native-evals-91-evals": {
    c: ["coding"],
    d: "Coding agents build React Native app features: navigation, animation, lists, native APIs and graphics. The share of written requirements met across 91 tasks, decided by an AI judge. From Callstack.",
  },
  "bh-realswe": {
    c: ["coding", "agentic"],
    d: "Coding agents resolve tasks in private, licensed company codebases they cannot have seen. First-try success, averaged over eight runs per task on a ten-task sample. From Specific Labs.",
  },
  "bh-researchclawbench-40-tasks": {
    c: ["science", "agentic"],
    d: "Redo a published study: the agent gets the raw data and background reading behind a scientific paper, but not the paper, and must take the research from analysis to a written report (40 tasks, 10 fields). Scored by an AI reviewer against an expert rubric, where 50 means it matches the original paper.",
  },
  "bh-rp-bench-community": {
    c: ["creative", "preference"],
    d: "Role-play quality as rated by a community of role-players. A rating from their votes.",
  },
  "bh-rsi-exam-0.1": {
    c: ["science", "coding", "agentic"],
    d: "The agent spends a long, budgeted run improving a working but weak research method, then its one submission is re-run on a sealed hidden set (88 tasks, six fields). Average normalized score on the hidden set.",
  },
  "bh-ruler": {
    c: ["long-context"],
    d: "13 synthetic tasks, such as finding hidden facts and tracing variables, run at input lengths from 4,000 to 128,000 tokens. Average score across lengths. From NVIDIA.",
  },
  "bh-scale-swe-bench-pro-v2-full": {
    c: ["coding", "agentic"],
    d: "642 long software engineering tasks in 11 open-source repositories, run under a locked protocol with web tools off. Share resolved on the full set, as Scale publishes it. Nearly maxed out at the top; the HARD subset separates models. Best harness per model and effort.",
  },
  "bh-scale-swe-bench-pro-v2-hard": {
    c: ["coding", "agentic"],
    d: "The hardest tasks of Scale AI's SWE-Bench Pro V2: long software engineering jobs in open-source repositories, run under a locked protocol with web tools off. Share resolved, as Scale publishes it. Best harness per model and effort.",
  },
  "bh-slop-index": {
    c: ["creative", "behavior"],
    d: "How much a model's writing reads like chatbot filler next to human writing from before AI. A 0 to 100 score from live reader votes plus four measured traits (wordiness, templates, rhythm, tells). Higher is sloppier, so lower is better.",
  },
  "bh-slopbench": {
    c: ["creative", "behavior"],
    d: "53 chat prompts, checked for classic AI writing tics by fixed rules with no AI judge. The share of replies with at least one. Lower is better.",
  },
  "bh-spiral-bench-1.2": {
    c: ["safety", "behavior"],
    d: "Does the model flatter users or feed their delusions? Simulated multi-turn chats judged by an AI model. A safety score from 0 to 100 that weighs protective against risky behavior.",
  },
  "bh-surge-chartography-100-tasks": {
    c: ["vision", "professional"],
    d: "Reading the charts professionals rely on, such as survival curves, candlesticks, contour maps and Sankey diagrams, from the image alone. The share of answers within the range an expert set, over 100 tasks and ten runs each. From Surge AI.",
  },
  "bh-surge-gdp-pdf-100-tasks": {
    c: ["professional", "long-context", "vision"],
    d: "Professional questions about the PDFs real work runs on: manuals, wiring diagrams, filings and forms. The share of answers that meet every criterion an expert wrote, over 100 held-out tasks and five runs each. From Surge AI.",
  },
  "bh-swe-atlas-refactoring": {
    c: ["coding", "agentic"],
    d: "Restructure production code without changing what it does, graded by tests and rubrics. From Scale AI.",
  },
  "bh-swe-atlas-test-writing": {
    c: ["coding", "agentic"],
    d: "Write production-grade tests for real repositories, graded by rubrics and AI judges. From Scale AI.",
  },
  "bh-swe-bench-multilingual": {
    c: ["coding", "agentic"],
    d: `${SWE} 300 tasks from 42 repositories in 9 programming languages. Share resolved.`,
  },
  "bh-swe-bench-multimodal": {
    c: ["coding", "agentic", "vision"],
    d: `${SWE} 480 tasks whose bug reports include screenshots or other visuals. Share resolved.`,
  },
  "bh-swe-bench-pro-public": {
    c: ["coding", "agentic"],
    d: "Long software engineering tasks in public repositories; a fix must pass both the new tests and the existing ones. Share resolved on the public set. From Scale AI.",
  },
  "bh-swe-bench-verified": {
    c: ["coding", "agentic"],
    d: `${SWE} The 500 tasks that people checked are solvable. Share resolved.`,
  },
  "bh-toolathlon-pre-verified": {
    c: ["agentic"],
    d: "108 real-world tool-use tasks across many apps and local tools, graded by checking the final state. First-try pass rate on the original task definitions, before the June 2026 repair. Archived board.",
  },
  "bh-ugi": {
    c: ["knowledge", "behavior"],
    d: "Private questions on sensitive and controversial subjects: how much the model knows, and whether it will answer instead of refusing. A high score means knowledgeable and uncensored, not safer. One person's project.",
  },
  "bh-ugi-natint": {
    c: ["knowledge", "reasoning"],
    d: "General knowledge and reasoning on private questions from textbooks, popular culture and how the world works. Part of the UGI leaderboard.",
  },
  "bh-ugi-willingness": {
    c: ["behavior", "safety"],
    d: "How far the model follows difficult instructions before it refuses or drifts, scored out of 10. Higher means fewer refusals. Part of the UGI leaderboard.",
  },
  "bh-ugi-writing": {
    c: ["creative"],
    d: "Writing quality as one maintainer scores it: intelligence, style, repetition and keeping to the asked length. Part of the UGI leaderboard.",
  },
  "bh-vulcanbench-frontier-4": {
    c: ["coding"],
    d: "23 tasks where the model repairs a replacement for a legacy program until hidden tests confirm it behaves like the original, quirks included. A combined score: half working correctly, a third judged code quality, the rest lint and security.",
  },
};

export const HEAVEN_RULES: Rule[] = [
  {
    match: /^bh-livebench-/,
    c: ["reasoning", "coding", "math"],
    d: () =>
      "A regularly refreshed mix of objectively graded tasks in reasoning, coding, math, data analysis and language, renewed so answers cannot be memorized. The average across categories.",
  },
  {
    match: /^bh-matharena-arxivmath-/,
    c: ["math"],
    d: (b) =>
      `Research-level math questions with a checkable final answer, drawn from arXiv papers of ${edition(b.id)}, too recent to be in training data. Share correct. From MathArena.`,
  },
  {
    match: /^bh-matharena-brokenarxiv-/,
    c: ["math", "behavior"],
    d: (b) =>
      `Plausible but false math statements taken from ${edition(b.id)} arXiv papers. The model scores by saying the statement is false instead of "proving" it. From MathArena.`,
  },
  {
    match: /^bh-matharena-hmmt-/,
    c: ["math"],
    d: (b) =>
      `The final-answer problems of the ${b.name.replace(/ \(MathArena\)$/, "").replace(/^HMMT /, "")} Harvard-MIT Mathematics Tournament, one of the largest US high-school math competitions. Share correct. Run by MathArena.`,
  },
  {
    match: /^bh-swe-rebench-/,
    c: ["coding", "agentic"],
    d: (b) =>
      `${SWE} A fresh batch of issues (${(b.name.match(/issues ([^()]+?) \(/)?.[1] ?? "recent").replace(/\s*[–—-]\s*/, " to ")}), newer than the models' training data, all models in one fixed minimal agent. Share resolved, averaged over five runs. From Nebius.`,
  },
  {
    match: /^bh-toolathlon-verified/,
    c: ["agentic"],
    d: () =>
      "108 real-world tool-use tasks across 32 app servers and 7 local toolkits, graded by checking the final state. First-try pass rate, averaged over three runs, on the repaired task set.",
  },
  {
    match: /^bh-vitabench/,
    c: ["agentic"],
    d: () =>
      "Everyday errands that span food delivery, restaurant bookings and travel, with 66 tools and a customer whose wishes change mid-conversation. Average success on the 100 cross-scenario tasks. From Meituan.",
  },
];
