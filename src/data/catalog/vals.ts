import type { Entry, Rule } from "./types";

const TB = (v: string): Entry => ({
  c: ["agentic", "coding"],
  d: `Hard technical tasks done by an agent in a command-line terminal. Share solved. Vals AI's run of Terminal-Bench ${v}.`,
});

export const VALS: Record<string, Entry> = {
  "vals-aime": {
    c: ["math"],
    d: "AIME problems, the US high-school competition exam whose answers are all integers. Share correct. Run by Vals AI.",
  },
  "vals-biomysterybench": {
    c: ["science", "agentic"],
    d: "Bioinformatics mysteries: the agent gets raw biological data and has to work out what is going on. Share solved. Anthropic's benchmark, run by Vals AI.",
  },
  "vals-case-law-v2": {
    c: ["professional", "knowledge"],
    d: "Questions about Canadian court cases, on a private set. Share correct. From Vals AI.",
  },
  "vals-code-migration": {
    c: ["coding", "agentic"],
    d: "Rewrite a real program in another programming language so that it still works. Vals AI's overall score.",
  },
  "vals-code-migration-v1.1": {
    c: ["coding", "agentic"],
    d: "Rewrite a real program in another programming language so that it still works. Version 1.1, the one inside the Vals Index; its own page still shows version 1. From Vals AI.",
  },
  "vals-corp-fin-v2": {
    c: ["professional", "long-context"],
    d: "Questions about long credit agreements, the contracts behind corporate loans. Share correct on a private set. From Vals AI.",
  },
  "vals-cua-bench": {
    c: ["agentic", "games", "vision"],
    d: "Computer-use agents play commercial video games with keyboard and mouse. Half the games are held out, so they cannot be practiced. From Vals AI.",
  },
  "vals-cyberbench-v1.1": {
    c: ["safety", "coding", "agentic"],
    d: "An agent reproduces real vulnerabilities found by fuzzing open-source software, with a working proof-of-concept input, and then patches the bug. From Vals AI.",
  },
  "vals-excel-modeling": {
    c: ["professional", "agentic"],
    d: "Agents build financial models in Excel. Share of tasks done correctly. From Vals AI.",
  },
  "vals-excel-modeling-v1.1": {
    c: ["professional", "agentic"],
    d: "Agents build financial models in Excel. Share of tasks done correctly. Version 1.1, the one inside the Vals Index; its own page still shows version 1. From Vals AI.",
  },
  "vals-finance-agent-v2": {
    c: ["professional", "agentic"],
    d: "An agent does the core tasks of a financial analyst. Share correct. From Vals AI.",
  },
  "vals-finance-agent-v2.1": {
    c: ["professional", "agentic"],
    d: "An agent does the core tasks of a financial analyst. Share correct. Version 2.1, the one inside the Vals Index; its own page still shows version 2. From Vals AI.",
  },
  "vals-gpqa": {
    c: ["science", "knowledge"],
    d: "Graduate-level multiple-choice questions in physics, chemistry and biology, written so the answer is hard to look up. Share correct. Run by Vals AI.",
  },
  "vals-harvey-legal-agent": {
    c: ["professional", "agentic"],
    d: "Legal work done by an agent using documents, spreadsheets, presentations and file tools. Harvey's benchmark, run by Vals AI.",
  },
  "vals-index-v2": {
    c: ["composite"],
    d: "One score for agent performance across finance, coding and legal tasks, weighted by each field's share of the economy. From Vals AI.",
  },
  "vals-finance-index": {
    c: ["composite"],
    d: "One score for agent performance on finance work: Finance Agent and Excel Modeling for securities and investments, Tax Agent Bench for tax, each weighted by its sector's share of U.S. GDP. From Vals AI.",
  },
  "vals-ioi-v2": {
    c: ["coding"],
    d: "Problems from the International Olympiad in Informatics, the top programming contest for high-school students. Vals AI's overall score.",
  },
  "vals-lcb": {
    c: ["coding"],
    d: "Competitive-programming problems collected after models were trained, so answers cannot be memorized. Share solved. Vals AI's run of LiveCodeBench.",
  },
  "vals-legal-research": {
    c: ["professional", "agentic"],
    d: "An agent researches legal questions across many areas of US law. Share correct. From Vals AI.",
  },
  "vals-legalbench": {
    c: ["professional", "reasoning"],
    d: "A wide range of open-source legal reasoning tasks. Share correct. Run by Vals AI.",
  },
  "vals-math500": {
    c: ["math"],
    d: "500 competition-style math problems on topics such as probability, algebra and trigonometry. Share correct. Run by Vals AI.",
  },
  "vals-medcode": {
    c: ["professional"],
    d: "Medical billing: the model reads a hospital record and assigns the diagnosis billing codes (ICD-10). The share of codes matching those of certified coders. From Vals AI.",
  },
  "vals-medqa": {
    c: ["professional", "knowledge"],
    d: "Medical exam questions, also used to check whether answers change with a patient's background. Share correct. Run by Vals AI.",
  },
  "vals-medscribe": {
    c: ["professional"],
    d: "Writing a doctor's clinical note for a patient visit. The share of documentation-quality rubric items the note meets. From Vals AI.",
  },
  "vals-mgsm": {
    c: ["math", "multilingual"],
    d: "Grade-school math word problems translated into many languages. Share correct. Run by Vals AI.",
  },
  "vals-mmlu-pro": {
    c: ["knowledge"],
    d: "Multiple-choice questions across 14 academic subjects in science, the humanities and social science. Share correct. Run by Vals AI.",
  },
  "vals-mmmu": {
    c: ["vision", "knowledge"],
    d: "College-level questions that can only be answered by reading an image, chart or diagram. Share correct. Vals AI's run of MMMU-Pro.",
  },
  "vals-mortgage-tax": {
    c: ["professional", "vision"],
    d: "Reading tax certificates supplied as images and getting the details right. Share correct. From Vals AI.",
  },
  "vals-multimodal-index": {
    c: ["composite"],
    d: "One weighted score across finance, coding and education tasks, including ones with images. From Vals AI.",
  },
  "vals-mysterymechanism": {
    c: ["science", "reasoning", "agentic"],
    d: "A black-box formula with unnamed inputs: the agent gets two examples and a small budget of experiments, then must write code for the hidden law (222 mechanisms from physics, biology, chemistry and more). The share recovered, checked on private test points. From Vals AI.",
  },
  "vals-poker-agent": {
    c: ["games"],
    d: "Models play multiplayer no-limit Texas Hold'em against each other. A skill rating from the results. From Vals AI.",
  },
  "vals-programbench-v1": {
    c: ["coding", "agentic"],
    d: "Write a whole program that reproduces a reference program's behavior. The share of public tasks where it passes every hidden behavior test. Run by Vals AI.",
  },
  "vals-programbench-v1-almost-resolved": {
    c: ["coding", "agentic"],
    d: "Write a whole program that reproduces a reference program's behavior. The share of public tasks where it passes at least 95% of the hidden behavior tests. Run by Vals AI.",
  },
  "vals-programbench-v1-raw-pass-rate": {
    c: ["coding", "agentic"],
    d: "Write a whole program that reproduces a reference program's behavior. The average share of hidden behavior tests passed per task. Run by Vals AI.",
  },
  "vals-proofbench-v1.1": {
    c: ["math"],
    d: "Proving math theorems, with each proof checked automatically. Share proved. From Vals AI.",
  },
  "vals-public-benefits-bench-v1": {
    c: ["professional", "knowledge"],
    d: "Can AI help people apply for food benefits? Questions about the US SNAP program and who qualifies. Share correct. From Vals AI.",
  },
  "vals-public-benefits-v1.1": {
    c: ["professional", "knowledge"],
    d: "Questions about the US SNAP food-benefit program and who qualifies. Share correct. From Vals AI.",
  },
  "vals-rsi-index-v1.1": {
    c: ["science", "coding", "agentic"],
    d: "Can a model do the research that builds the next model? Autonomous AI research and engineering tasks, scored against published, human and frontier-model results. Overall score. From Vals AI.",
  },
  "vals-sage": {
    c: ["vision", "math"],
    d: "The model grades a student's handwritten university math and computer-science homework against a rubric of point deductions. Balanced accuracy, where 50% is chance. From Vals AI.",
  },
  "vals-skillsbench": {
    c: ["agentic"],
    d: "Practical agent tasks done with task-specific skills, packaged how-to instructions, available to the agent. Share done correctly, averaged over three trials. Run by Vals AI.",
  },
  "vals-srebench": {
    c: ["safety", "coding", "agentic"],
    d: "Software reverse engineering: the agent gets a compiled program with no source code and must work out what it does, from network protocols to malware. Accuracy on checkable questions. From Vals AI.",
  },
  "vals-swebench": {
    c: ["coding", "agentic"],
    d: "Fix real GitHub issues in open-source repositories, on the human-checked SWE-bench Verified tasks. Share resolved. Vals AI's run.",
  },
  "vals-financial-coaching": {
    c: ["professional", "knowledge"],
    d: "Coaching people through the money problems they actually bring to a chatbot, like eviction papers or missed mortgage payments. The share of what a good financial coach would cover that the answer includes. From Vals AI with NextLadder.",
  },
  "vals-tax-agent": {
    c: ["professional", "agentic"],
    d: "An agent answers research-grade US tax questions. Share correct. From Vals AI.",
  },
  "vals-tax-eval-v2": {
    c: ["professional"],
    d: "Tax questions with reference answers, written by Vals AI. Share correct.",
  },
  "vals-terminal-bench-2": TB("2.0"),
  "vals-terminal-bench-2-1": TB("2.1"),
  "vals-terminal-bench-4": {
    c: ["agentic", "coding"],
    d: "Professional computer-work tasks done by an agent in a terminal. Share solved. Vals AI's own run of Terminal-Bench 4.0, with a different set of systems from tbench.ai's board, so the two are kept apart.",
  },
  "vals-terminal-bench-science": {
    c: ["science", "agentic"],
    d: "Scientific research workflows done in a terminal, contributed by practicing scientists across five fields. Share passed. Vals AI's run of Terminal-Bench Science.",
  },
  "vals-time-horizon-ksp": {
    c: ["agentic", "games"],
    d: "A five-day autonomous run through 30 Kerbal Space Program missions. Progress through the missions, with partial credit inside a mission. From Vals AI.",
  },
  "vals-vcb-1-100": {
    c: ["coding", "agentic"],
    d: "Extend a working web app across a long chain of requests that build on each other. Vals AI's overall score.",
  },
  "vals-vibe-code-v1-1": {
    c: ["coding", "agentic"],
    d: "Build a working web app from scratch from a written request. Vals AI's overall score.",
  },
  "vals-vibe-code-v1-1-1": {
    c: ["coding", "agentic"],
    d: "Build a working web app from scratch from a written request; a browser agent then uses it against hidden tests, and a test passes only if every step works. Same apps as 1.1, graded more strictly. From Vals AI.",
  },
  "vals-voice-code-bench": {
    c: ["other"],
    d: "Speech to text on English workplace recordings that contain exact values such as addresses, emails, dates and file paths. Share of tasks where the values come through correctly. From Vals AI.",
  },
  "vals-web-search-index": {
    c: ["knowledge", "professional", "agentic"],
    d: "Finance and legal research that needs the web: compares each lab's built-in search with independent search tools. From Vals AI.",
  },
};

export const VALS_RULES: Rule[] = [
  {
    match: /^vals-rsi-index-v[\d.]+-/,
    c: ["science", "coding", "agentic"],
    d: (b) =>
      `The "${b.name.split(": ").slice(1).join(": ")}" part of the Vals RSI Index: autonomous AI research and engineering, scored against published, human and frontier-model results.`,
  },
];
