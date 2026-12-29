// Assistant eval: npx tsx scripts/assistant-eval/run.mts [--route openai:gpt-6-luna:low | anthropic:claude-sonnet-5-5:medium | openrouter:<id>:low]
//   [--model <OpenRouter id>] [--cases a,b] [--repeat 1] [--budget 0.5: dollars, agent and grader together] [--no-grade: hard checks only, no paid grader]. The default route is the assistant's own: GPT-6 Luna on OpenAI's API.
// Runs every case through the real agent loop on the pinned snapshot, checks hard requirements, asks
// the LLM grader whether the response is reasonable, and writes results to scripts/assistant-eval/results/.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
const { loadSnapshot } = await import("../../src/data/load");
const { AGENT_MODEL } = await import("../../src/agent/agent");
const { CASES, EVAL_SNAPSHOT, configFor } = await import("./cases");
const { runCase } = await import("./harness");
const { judge, describeRun, JUDGE_MODEL } = await import("./judge");

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const noGrade = process.argv.includes("--no-grade"),
  only = arg("cases")?.split(","),
  repeat = Number(arg("repeat") ?? 1),
  spend = { left: Number(arg("budget") ?? 0.5) };
const [provider, routeModel, effort] = (
  arg("route") ??
  (arg("model")
    ? `openrouter:${arg("model")}:low`
    : process.env.OPENAI_API_KEY
      ? "openai:gpt-6-luna:low"
      : `openrouter:${AGENT_MODEL}:low`)
).split(":");
if (
  !["anthropic", "openai", "openrouter"].includes(provider) ||
  !routeModel ||
  !["low", "medium", "high"].includes(effort ?? "low")
)
  throw new Error("--route is provider:model:effort");
const route = {
  provider,
  model: routeModel,
  effort: effort ?? "low",
  pool: "base",
} as import("../../src/agent/providers").Route;
// The grader runs on OpenRouter, and so does an openrouter route.
const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey && (!noGrade || provider === "openrouter")) throw new Error("OPENROUTER_API_KEY missing from .env.local");
const model = `${provider}:${routeModel}:${route.effort}`;
const snapshot = (await loadSnapshot(EVAL_SNAPSHOT))!;
const cases = CASES.filter((c) => !only || only.includes(c.id));

type Row = {
  id: string;
  kind: string;
  run: number;
  pass: boolean;
  checks: string[];
  score: number;
  issues: string[];
  costUsd: number;
  seconds: number;
  transcript: string;
  tools: string[];
  calls: { name: string; args: Record<string, unknown>; result: string }[];
};
const rows: Row[] = [];
let graderCost = 0;
const queue = cases.flatMap((c) => Array.from({ length: repeat }, (_, run) => ({ c, run })));
async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    // Out of money is not a failed case: leave the rest unrun and say so below.
    if (spend.left <= 0) {
      queue.unshift(job);
      return;
    }
    const { c, run } = job,
      config = configFor(c, snapshot),
      env = { snapshot, config };
    const r = await runCase({
      snapshot,
      config,
      prompt: c.prompt,
      history: c.history,
      view: { page: "builder", theme: "bone", mode: "system", ...c.view },
      route,
      spend,
    });
    const failed = c.checks.map((check) => check(r, env)).filter((x): x is string => !!x);
    const facts = c.facts ? await c.facts(env) : "";
    const v = noGrade ? { score: 0, pass: true, issues: [], costUsd: 0 } : await judge(c, r, facts, snapshot, apiKey!);
    spend.left -= v.costUsd;
    graderCost += v.costUsd;
    const row = {
      id: c.id,
      kind: c.kind,
      run,
      pass: !failed.length && v.pass,
      checks: failed,
      score: v.score,
      issues: v.issues,
      costUsd: r.costUsd,
      seconds: r.seconds,
      transcript: describeRun(r, snapshot),
      tools: r.tools.map((t) => t.name),
      calls: r.tools.map((t) => ({ name: t.name, args: t.args, result: JSON.stringify(t.result).slice(0, 600) })),
    };
    rows.push(row);
    console.log(
      `${row.pass ? "PASS" : "FAIL"} ${c.id}${repeat > 1 ? ` #${run + 1}` : ""}  grade ${v.score}/5  $${r.costUsd.toFixed(4)}  ${r.seconds.toFixed(0)}s  [${row.tools.join(" → ")}]${failed.length ? `\n     checks: ${failed.join("; ")}` : ""}${!v.pass || v.score < 4 ? `\n     grader: ${v.issues.join("; ")}` : ""}`,
    );
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

const passed = rows.filter((r) => r.pass).length,
  cost = rows.reduce((s, r) => s + r.costUsd, 0),
  mean = rows.reduce((s, r) => s + r.score, 0) / rows.length;
console.log(
  `\n${model}: ${passed}/${rows.length} passed · mean grade ${mean.toFixed(2)} · agent cost $${cost.toFixed(3)} · median ${[...rows].sort((a, b) => a.seconds - b.seconds)[Math.floor(rows.length / 2)]?.seconds.toFixed(0)}s · grader ${noGrade ? "off" : `${JUDGE_MODEL} $${graderCost.toFixed(2)}`}`,
);
mkdirSync("scripts/assistant-eval/results", { recursive: true });
const file = `scripts/assistant-eval/results/${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}-${model.replace(/\//g, "_")}.json`;
writeFileSync(
  file,
  JSON.stringify(
    {
      model,
      snapshot: EVAL_SNAPSHOT,
      judge: JUDGE_MODEL,
      passed,
      total: rows.length,
      meanGrade: +mean.toFixed(2),
      costUsd: +cost.toFixed(4),
      graderCostUsd: +graderCost.toFixed(4),
      rows: rows.sort((a, b) => a.id.localeCompare(b.id) || a.run - b.run),
    },
    null,
    2,
  ),
);
console.log(`results: ${file}`);
if (queue.length)
  console.log(
    `STOPPED: the --budget ran out with ${queue.length} runs left (${[...new Set(queue.map((j) => j.c.id))].join(", ")}). This is not a full pass.`,
  );
if (passed < rows.length || queue.length) process.exitCode = 1;
