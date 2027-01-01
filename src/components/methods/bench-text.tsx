/** The words of `/benchmarks/methodology`, cut into the pieces the page places and folds away. */
import type { BenchData } from "./method-types";

export const INTRO =
  "The directory shows two numbers Priors calculates itself. Neither is a model’s result: they describe the benchmark. Leaderboard scores stay exactly as published.";

export const QUALITY = {
  name: "Quality",
  lead: "A score from 0 to 100 for how useful a benchmark is for telling current models apart. It’s a weighted sum of eight parts, each also 0 to 100.",
  parts: "Every benchmark’s page shows its own parts, and the directory can list them as columns.",
  adjust: "Then points are added or taken away, and the total stays between 0 and 100:",
  toggle:
    "The directory’s Bonuses and penalties toggle (on by default) lets you switch these adjustments off to sort by the eight weighted parts alone, and each benchmark’s page shows its score before and after they are applied.",
  researched:
    "The test set, release date and grading method of each benchmark were researched from its publisher’s pages in November 2026 and are corrected as mistakes turn up.",
  caveat:
    "Quality doesn’t prove a benchmark is valid or free of training contamination, and part of it is our judgment.",
  guides: "The same score guides the benchmarks suggested in the ranking flow and the builder.",
};
export const adjustments = (d: BenchData) => [
  { points: d.adjust.preferred, text: `for the benchmarks marked ${d.recommendedName}`, names: d.preferred },
  { points: d.adjust.epochVerified, text: "for benchmarks verified by Epoch AI", names: d.epoch },
  { points: d.adjust.superseded, text: "for a few older versions with a clear replacement", names: [] },
  {
    points: d.adjust.staleFrontier,
    text: `if its results were last updated before ${d.frontierDate}, when the current frontier models began to ship`,
    names: [],
  },
];
export const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);

export const RECOMMENDED = {
  name: "Recommended",
  lead: "The directory’s default order: quality, lifted by how many published Priors pages give the benchmark weight and how many people starred it.",
  formula: (page: number, star: number) => `quality + ${page} × log2(1 + pages using it) + ${star} × log2(1 + stars)`,
  example: (page: number, star: number) =>
    `One page adds ${page} points and three add ${page * 2}. One star adds ${star} and three add ${star * 2}. Each doubling adds the same again, so the first few count most.`,
};

export const COST = {
  name: "Cost per task",
  lead: "Cost is what a model actually spent on a benchmark’s tasks, never its token price alone.",
  priced:
    "By default it is then priced the way subscribers pay: measured cost times the model’s share of API price on a subscription plan.",
  plan: "Each model uses its best common plan (the most subsidized of the lab’s own current plans and widely used resellers such as OpenCode Go; Command Code, which few people use, only when no other plan beats the API price) until you pick one for its lab in a cost chart’s settings, and the share assumes the plan’s full allowance is used. A new OpenAI model with no plan data yet is estimated from Codex’s published limits. A model with no plan data at all stays at API price. Plan data comes from SemiAnalysis where it has published a figure, then Real API Pricing.",
  api: "The Pricing setting in a cost chart switches the whole chart to API prices.",
  free: "A model a provider serves free today costs nothing on subscription pricing. Turn off Count free tiers in a cost chart’s settings to price it on its paid plans instead, or at API price if it has none.",
  tiers:
    "Speed tiers, under a cost chart’s settings, run the same model faster or cheaper. Cost moves by the tier’s price. Under subscription pricing, a tier a plan covers spends its allowance faster: Fast on OpenAI’s plans, and Ultrafast on ChatGPT Pro 500, or from Pro 20x for GPT-6.2 Sol. OpenAI sets the rate per model. Flex and Claude Opus Fast are outside every plan, so they cost what the API charges, even on a chart priced by subscription.",
};

export const SPEED = {
  name: "Speed and time per task",
  output:
    "Output speed comes from Artificial Analysis. Since its Performance Benchmarking v3.0.0 it covers a request’s full duration, time to first token included, averages its workloads over the past 5 days, and counts a request that fails on the endpoint’s side as 0. It used to be the median of one prompt size, so values before Nov 4, 2026 are not comparable with later ones.",
  time: "Artificial Analysis’ time per task is computed, not timed: output tokens per Intelligence Index task divided by output speed. It leaves out the time tools take to run. Other sources’ time per task, such as DeepSWE’s, is the measured length of a run.",
  tiers:
    "A speed tier’s speed is measured against the same model’s standard tier, by Artificial Analysis where it benchmarks the tier and otherwise from OpenRouter’s real traffic. It is measured on one effort and applied to every effort, since a model’s output speed barely moves with effort. The two sources can disagree widely, and each mark says which it uses.",
};
export const TheirMethod = () => (
  <p>
    <a
      className="mth-link"
      href="https://artificialanalysis.ai/methodology/performance-benchmarking"
      target="_blank"
      rel="noreferrer"
    >
      Their method
    </a>
  </p>
);

export const COLUMNS = {
  name: "The other columns",
  list: [
    { id: "top", name: "Top model", text: "The best score the benchmark reports, older models included." },
    { id: "models", name: "Models", text: "How many the publisher has measured. Priors’ estimates don’t count." },
    { id: "mixes", name: "Mixes", text: "How many published Priors pages give it weight." },
  ],
};
