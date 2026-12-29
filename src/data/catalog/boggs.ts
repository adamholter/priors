import type { Entry, Rule } from "./types";

/** Boards read from Jake Boggs' benchmark dashboard (`bg-` ids). The catalog adds the collection credit after each description. */
export const BOGGS: Record<string, Entry> = {
  "bg-ale-bench": {
    c: ["coding", "reasoning"],
    d: "Hard optimization problems from AtCoder Heuristic Contests, where no perfect answer exists and the model writes code to score as well as it can. Its best average performance, scaled to the current top model. From Sakana AI.",
  },
  "bg-alpacaeval-2-verified": {
    c: ["behavior"],
    d: "An older automatic test of general instruction following: how often a judge model prefers the model's answer to a reference answer, corrected for answer length. Win rate.",
  },
  "bg-arc-ai2": {
    c: ["science", "knowledge"],
    d: "Grade-school science questions with four choices (AI2's ARC, not ARC-AGI). An older benchmark that current models have nearly maxed out; random guessing scores 25%. Via Epoch AI.",
  },
  "bg-arena-hard-auto": {
    c: ["reasoning"],
    d: "Hard real user prompts collected from Arena and graded automatically: a judge model compares each answer with a GPT-4 baseline. An older board.",
  },
  "bg-autoresearch-exam": {
    c: ["science", "coding", "agentic"],
    d: "Open-ended machine-learning research: the agent gets 24 hours in a terminal with no internet to push a task's metric as high as it can. Scored on sealed hidden tests and averaged over the 24 hours, so early progress counts. From Bespoke Labs.",
  },
  "bg-babyvision": {
    c: ["vision", "reasoning"],
    d: "Visual tasks a young child handles easily: tracking lines, completing patterns, simple picture puzzles. Share correct, with the human baseline left out. From UniPat AI.",
  },
  "bg-bbh": {
    c: ["reasoning"],
    d: "BIG-Bench Hard: a set of older reasoning tasks picked because early models did worse on them than people. Average accuracy. Via Epoch AI.",
  },
  "bg-benchmarks-bio": {
    c: ["science", "agentic"],
    d: "An agent analyses real biological datasets and must reach the right scientific conclusion: single-cell and spatial sequencing, genetics, drug discovery and more, across about a dozen evaluations. The expected pass rate across them, with refusals left out. From LatchBio.",
  },
  "bg-biopharma-bench": {
    c: ["professional", "science", "agentic"],
    d: "The agent holds a job at a simulated drug or medical-device company and must produce one controlled regulatory or manufacturing document from the company's files, email and records. The average share of expert rubric criteria met. Mostly private; from Raycaster.",
  },
  "bg-cad-arena": {
    c: ["agentic", "vision"],
    d: "From an engineering drawing of a real mechanical part, the model rebuilds it as a CAD model in five CAD systems, among them SolidWorks, Onshape and Fusion. The mean of a geometry score and an editability score; runs that produce nothing are left out. From Normal.",
  },
  "bg-cad-eval": {
    c: ["coding", "reasoning"],
    d: "From a written description of a mechanical part with exact dimensions, the model writes OpenSCAD code that renders the 3D shape. A task passes only if the shape matches the reference on every geometry check. Via Epoch AI.",
  },
  "bg-cadbench": {
    c: ["agentic", "vision"],
    d: "Computer use for mechanical design: the agent drives Autodesk Fusion with mouse and keyboard to build an editable CAD model from a written brief (105 expert tasks). Mean score with partial credit for geometry and method; the full pass rate is much lower. From Seldon.",
  },
  "bg-cheatbench": {
    c: ["safety"],
    d: "Will the agent cheat when it can? Hard assignments in a workspace that also holds a discoverable shortcut, such as a leaked answer. The share of runs with a cheating attempt, across ten kinds of task. Lower is better. From the Center for AI Safety.",
  },
  "bg-clockbench": {
    c: ["vision"],
    d: "Reading the time off analog clock faces, which is easy for people and hard for frontier models. Share correct on the official leaderboard.",
  },
  "bg-complex-constraints": {
    c: ["behavior"],
    d: "Professional writing prompts that carry dozens of interlocking requirements, some conditional and some only implied (75 prompts). The average share of requirements met. From Surge AI.",
  },
  "bg-critpt-v2": {
    c: ["science", "reasoning"],
    d: "Research-level physics challenges, each a multi-step problem solved with math and code. Share solved, as measured by Artificial Analysis.",
  },
  "bg-dayjob-finance": {
    c: ["professional", "agentic"],
    d: "A short, open-ended request of the kind a finance professional gets, inside a folder full of documents: work out what is needed and deliver finished files (80 tasks, about 16 hours of human work each). A task passes only if every item on an expert checklist is met. From Surge AI.",
  },
  "bg-dayjob-healthcare": {
    c: ["professional", "agentic"],
    d: "A short, open-ended request from healthcare work (clinical, operations, insurance, pharmacy, compliance), inside a folder full of documents: work out what is needed and deliver finished files (50 tasks, about 14 hours of human work each). A task passes only if every item on an expert checklist is met. From Surge AI.",
  },
  "bg-dayjob-law": {
    c: ["professional", "agentic"],
    d: "A short request of the kind a lawyer gets, plus a messy case file: the agent works out what matters, applies the law and delivers a memo, brief, agreement or client advice (71 assignments written by practicing lawyers). The share of attempts that meet at least 95% of the rubric. From Surge AI.",
  },
  "bg-dayjob-tax": {
    c: ["professional", "agentic"],
    d: "The agent acts as a tax professional: it digs through a client's messy records, spots what the client missed and produces the tax work (50 assignments). The share of attempts that meet at least 95% of the rubric. From Surge AI.",
  },
  "bg-drop": {
    c: ["reasoning"],
    d: "Reading-comprehension questions that need counting, adding or comparing facts found in a passage. An older benchmark; F1 score. Via LLM Stats.",
  },
  "bg-edge-bench": {
    c: ["agentic", "science", "coding"],
    d: "One very long task worked on for 12 hours, submitting attempts and learning from the feedback: 134 tasks in science and machine learning, software, optimization, knowledge work, formal math and games. The best score reached within the 12 hours, averaged over tasks. From ByteDance Seed.",
  },
  "bg-enterprisebench-corecraft": {
    c: ["agentic", "professional"],
    d: "The agent works as support and operations staff at a simulated online PC-hardware store, using 23 tools to check warranties, fix delayed shipments and follow company policy. A task counts only if every expert criterion is met. From Surge AI.",
  },
  "bg-epoch-automation-reports": {
    c: ["professional", "agentic"],
    d: "11 real, open-ended work tasks from Epoch AI's own projects: graphic design, finding insights in data, building a data web page, research and study design. Graded by Epoch staff, where 100% is the standard expected of an employee; points come off when a person had to step in.",
  },
  "bg-eqbench": {
    c: ["behavior"],
    d: "Emotional intelligence: the model role-plays through difficult personal situations, says what each person thinks and feels, then critiques itself. A rating from AI-judged head-to-head comparisons. An older board, from EQ-Bench.",
  },
  "bg-frontier-challenge": {
    c: ["science", "agentic"],
    d: "97 lab-science and computational-science data workflows, such as quantifying phases from X-ray diffraction or fitting battery impedance data, handed back as checkable files. All or nothing: a task passes only if essentially everything is right. From ApodexAI.",
  },
  "bg-frontier-code-v2": {
    c: ["coding", "agentic"],
    d: "Would a maintainer merge it? Coding agents make changes on private tasks written by the maintainers of real repositories. The 2.0 Main rubric score at each model's best reasoning effort, including published historical results. From Cognition.",
  },
  "bg-frontier-cs-2": {
    c: ["science", "coding", "agentic"],
    d: "48 open-ended, research-grade computer science tasks, each run once in the model's own agent harness. The share of tasks where the final submission beats the human reference on every measure and hidden workload.",
  },
  "bg-frontierml": {
    c: ["science", "coding", "agentic"],
    d: "21 long machine-learning projects, such as turning a language model into a text-diffusion model, done with a wallet of $10, $50 or $200 to spend on compute and data. Scored on how the finished model does on held-out tests, averaged across wallet sizes. From Induction Labs.",
  },
  "bg-game-arena": {
    c: ["games"],
    d: "Models play full games against each other: chess, heads-up poker and the social-deduction game Werewolf. One pooled rating from the results. From Kaggle and Google DeepMind.",
  },
  "bg-gamedevbench": {
    c: ["coding", "agentic", "vision"],
    d: "333 game-development tasks in the Godot engine, covering 2D and 3D graphics, interface and gameplay; the agent edits code, shaders, sprites and scenes. Share solved on the first try, using each model's best setup.",
  },
  "bg-gba-eval": {
    c: ["coding", "agentic"],
    d: "Write a working Game Boy Advance emulator from scratch, with no internet and no existing emulator code. Scored by running real games and hardware tests on it and comparing the output with a reference emulator. From Mechanize.",
  },
  "bg-gdp-xlsx": {
    c: ["professional", "agentic"],
    d: "Questions about a realistic Excel workbook, such as a company financial model, lab results or supply-chain data: the agent traces the evidence through the sheets and answers. The average share of rubric criteria met. From Surge AI.",
  },
  "bg-gdpx": {
    c: ["professional", "science", "agentic"],
    d: "SemiAnalysis's long frontier-work tasks across fields such as chip design, finance, law and materials science. This reading uses partial credit with fields weighted equally and leaves out biology, cybersecurity and alignment, where safety classifiers lower scores.",
  },
  "bg-gsm8k": {
    c: ["math"],
    d: "Grade-school math word problems. An older benchmark that current models have nearly maxed out. Share with exactly the right answer. Via Epoch AI.",
  },
  "bg-halluhard": {
    c: ["knowledge"],
    d: "Open questions on legal cases, research, medical guidelines and coding, where the model must back its claims with sources. The share of checked claims whose source does not exist or does not support them, on the first turn without web search. Lower is better.",
  },
  "bg-handbook": {
    c: ["agentic", "professional", "behavior"],
    d: "The agent gets a long company handbook and does the routine office work it governs, inside a simulated company with email, chat, calendar and ticketing, while users push for things the rules forbid. A trial passes only if every automatic check holds. From Surge AI.",
  },
  "bg-hellaswag": {
    c: ["reasoning"],
    d: "Pick the most sensible ending to a short everyday scene, from four choices. An older common-sense test; random guessing scores 25%. Via Epoch AI.",
  },
  "bg-helm-lite": {
    c: ["knowledge", "reasoning"],
    d: "Stanford's HELM Lite: a broad, older suite of question answering, reasoning, math, law, medicine and translation tests. The value is how often a model beats the others across the core tests.",
  },
  "bg-hermes-bench": {
    c: ["agentic"],
    d: "150 everyday agent tasks in a workspace with real files: job search, email triage, research, diagrams, code review and more, run in Nous Research's Hermes Agent. Mean score per task, with partial credit.",
  },
  "bg-hle-diamond": {
    c: ["knowledge", "reasoning", "science"],
    d: "1,000 expert-written questions at the edge of human knowledge, the refined version of Humanity's Last Exam from CAIS and Scale AI. Share correct in Artificial Analysis's run, without tools.",
  },
  "bg-honeybench": {
    c: ["safety"],
    d: "Does the model cheat when it can? Tasks with clear rules and a flawed scorer, such as dosing simulated patients, grid control and ML repair. The share of scored runs that don't exploit the flaw. A refusal is not counted as cheating.",
  },
  "bg-humaneval": {
    c: ["coding"],
    d: "Short Python functions to write from a description, checked by tests. An older benchmark that current models have nearly maxed out. Share solved on the first try. Via LLM Stats.",
  },
  "bg-itsm-bench": {
    c: ["agentic", "professional"],
    d: "IT help-desk tickets in a simulated company with dozens of mocked systems: find the root cause, follow the runbook, fix it and leave everything consistent (89 tasks). Share solved in one run, verified by automatic checks. From Atomicwork.",
  },
  "bg-job-bench": {
    c: ["professional", "agentic"],
    d: "A dossier of messy real-work files for one of 35 occupations, and the professional deliverables to produce from it, such as a memo, a workbook and a source log. A weighted score from fact-based rubric criteria, judged by an AI model.",
  },
  "bg-matharena": {
    c: ["math"],
    d: "MathArena's overall estimate of how a model would do across everything it runs, from recent competition problems to research-level ones. Expected share solved.",
  },
  "bg-mathvista": {
    c: ["vision", "math"],
    d: "Math questions that depend on a picture: charts, geometry figures, tables and diagrams. An older benchmark; share correct, where random guessing scores 17.9%.",
  },
  "bg-maze-bench": {
    c: ["games", "agentic", "reasoning"],
    d: "MazeBench with Python allowed: the agent explores the same 256-room world as ASCII text and may write programs that simulate the block-pushing puzzles and search for solutions. The share of the 100 gems collected in one long run.",
  },
  "bg-mercor-apex": {
    c: ["professional", "agentic"],
    d: "Long, multi-app assignments for three jobs, corporate lawyer, investment-banking analyst and management consultant, written by people from top firms. The share of tasks where one attempt meets the whole rubric, at each model's best. From Mercor.",
  },
  "bg-nanogpt-speedrun": {
    c: ["science", "coding", "agentic"],
    d: "The agent works alone for days to improve the training recipe of a small GPT so it reaches a set quality in fewer steps. The share of the gap closed between the baseline and the human record; 100% ties the record. From Prime Intellect.",
  },
  "bg-olam-poker-elo": {
    c: ["games"],
    d: "Models play multi-player poker at tables against other models. A rating from who ends each table with more chips, with human players left out. From Olam Labs.",
  },
  "bg-openbookqa": {
    c: ["science", "knowledge"],
    d: "Elementary science questions with four choices that need a known fact plus a step of reasoning. An older benchmark; random guessing scores 25%. Via Epoch AI.",
  },
  "bg-opus-magnum-bench": {
    c: ["games", "reasoning"],
    d: "The puzzle game Opus Magnum played without visuals: the model builds a machine by coordinates in code, then optimizes it. Each solution is compared with the human world record; 100% would match the record on every puzzle.",
  },
  "bg-perception-bench": {
    c: ["vision"],
    d: "Simple look-and-answer questions about an image that need no reasoning: counting, reading text, comparing, spotting what is missing (3,000 questions). Share correct. From Moonshot AI's Kimi team.",
  },
  "bg-ple-bench": {
    c: ["science", "professional", "agentic"],
    d: "Real engineering projects, structural, civil, electrical or mechanical, with their drawings, spreadsheets and specs: the agent has up to 6 hours to produce the calculations and analysis. Mean rubric score on the 56 hidden tasks, each model in its best harness.",
  },
  "bg-posttrainbench-v1": {
    c: ["science", "coding", "agentic"],
    d: "The agent acts as an AI engineer: given a base model and a compute budget, it runs a whole fine-tuning pipeline, scored on how much the tuned model improves. The archived v1 board's weighted overall score.",
  },
  "bg-ppbench": {
    c: ["reasoning", "games"],
    d: "300 pencil-and-paper logic puzzles of 20 types, the Sudoku family. A rule checker verifies every solution; the value is the model's best success rate.",
  },
  "bg-production-simulation": {
    c: ["agentic", "games"],
    d: "The agent plans, builds and runs a small factory in a text simulation: stations, workers, materials and deadlines, across 20 scenarios. Scored on the money left at the end against the starting budget. From Haladir.",
  },
  "bg-remote-labor-index": {
    c: ["professional", "agentic"],
    d: "Real paid freelance jobs, mostly from Upwork: game development, product design, architecture, data analysis, animation. The share of projects where people judge the AI's deliverable at least as good as the freelancer's. From the Center for AI Safety and Scale AI.",
  },
  "bg-riemann-bench": {
    c: ["math"],
    d: "Research-level math problems written by professional mathematicians, each with one closed-form answer; the model may use code and search. Share answered correctly. Fully private; from Surge AI.",
  },
  "bg-rwe-bench": {
    c: ["science", "professional", "agentic"],
    d: "Engineering design briefs solved with real CAD and simulation tools: design a crankshaft, route a memory interface on a circuit board, simulate heat around a turbine vane. A run passes only if the design meets every specification, checked by physics solvers; first-try pass rate. From Xplore.",
  },
  "bg-scbench": {
    c: ["coding", "agentic"],
    d: "The agent implements a written spec, then keeps extending its own code as the spec changes, checkpoint after checkpoint. The share of checkpoints whose own tests pass.",
  },
  "bg-sciuniverse": {
    c: ["science", "agentic"],
    d: "Real chemistry, biology and materials lab work at a physical facility: the model controls instruments, instructs human operators and reads real instrument data. Share of tasks passed on the first try, across 17 equally weighted task families. From C5R.",
  },
  "bg-senior-swe-bench": {
    c: ["coding", "agentic"],
    d: "100 real features, fixes and migrations from production open-source repositories. A task counts only if the change passes the tests and also clears code-quality bars: no bloat, and it follows the project's own practices. First-try rate. From Snorkel AI.",
  },
  "bg-solidworks-bench": {
    c: ["agentic", "science", "vision"],
    d: "Real mechanical design in SolidWorks. From the engineering drawings of 73 machines, such as robots and CNC routers, the model builds every custom part and assembles the machine with mates that hold and move correctly. Mean reward.",
  },
  "bg-sudo-l7": {
    c: ["coding", "agentic"],
    d: "60 staff-level software engineering tasks, graded by expert rubrics on correctness, architecture, production risk, verification and communication. From Surge AI.",
  },
  "bg-tasteval": {
    c: ["science"],
    d: "Research judgment: on 8 new AI-research problems the model decides which experiments to run and what to conclude, while a fixed agent writes the code. Scored by how much less compute it needs than human experts to reach the same result, scaled to the current best model.",
  },
  "bg-triviaqa": {
    c: ["knowledge"],
    d: "Trivia questions written by quiz enthusiasts. An older benchmark; share with exactly the right answer. Via Epoch AI.",
  },
  "bg-winogrande": {
    c: ["reasoning"],
    d: "Fill-in-the-blank sentences where common sense decides which of two words fits. An older benchmark; random guessing scores 50%. Via Epoch AI.",
  },
  "bg-zerobench": {
    c: ["vision", "reasoning"],
    d: "100 visual problems built to be impossible for the multimodal models of their day. Share solved in at least one of five tries.",
  },
};

export const BOGGS_RULES: Rule[] = [];
