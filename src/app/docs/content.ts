/** The facts in the docs: every address of the API with a live example, and what a webhook takes and sends. The rules behind them are in `src/lib/public-api.ts` and `convex/webhookRules.ts`. */

export const ORIGIN = "https://mypriors.com";

export interface Param {
  name: string;
  what: string;
  kind: "text" | "number" | "flag" | "pick" | "topic";
  options?: string[];
  /** Part of the path, not the query. */ path?: boolean;
}
export type Row = Record<string, unknown>;
export interface Endpoint {
  id: string;
  path: string;
  what: string;
  params: Param[];
  start: Record<string, string>;
  fields: [string, string][];
  note?: string;
  table?: { list: (d: Row) => Row[]; cols: [string, (r: Row) => string | number | undefined][] };
}

export const TOPIC_NAMES = [
  "coding",
  "agentic",
  "finance",
  "legal",
  "medical",
  "math",
  "science",
  "professional",
  "creative",
];
const usd = (v: unknown) =>
  typeof v === "number" ? `$${v >= 1 ? v.toFixed(2) : Number(v.toPrecision(2)).toString()}` : undefined;
const text = (v: unknown) => (v === undefined || v === null ? undefined : (v as string | number));
const pickParams: Param[] = [
  { name: "topic", kind: "topic", what: "A kind of work, or any word to search benchmarks for. Commas for several." },
  { name: "top", kind: "number", what: "How many models, up to 50." },
  { name: "sort", kind: "pick", options: ["cost", "planCost", "speed"], what: "Reorder the top models." },
  { name: "maxCost", kind: "number", what: "The most a task may cost, in dollars at API prices." },
  { name: "open", kind: "flag", what: "Open-weight models only." },
  { name: "older", kind: "flag", what: "Include models a newer version has replaced." },
  { name: "models", kind: "text", what: "These model ids, instead of the top ones." },
];
const csv: Param = { name: "format", kind: "pick", options: ["csv"], what: "A table instead of JSON." };

export const ENDPOINTS: Endpoint[] = [
  {
    id: "top",
    path: "/top",
    what: "The best models for a kind of work, with what a task costs on each.",
    params: [...pickParams, csv],
    start: { topic: "coding", top: "5" },
    fields: [
      ["standing", "0 to 100. Average place on the topic's benchmarks"],
      ["score", "On the site's default index"],
      ["effort", "The reasoning effort the numbers are for"],
      ["costUsd", "Measured cost of one task at API prices"],
      ["planCostUsd", "The same task on the lab's own plan"],
      ["seconds", "Time for one task"],
    ],
    table: {
      list: (d) => (d.models as Row[]) ?? [],
      cols: [
        ["", (r) => text(r.rank)],
        ["Model", (r) => text(r.name)],
        ["Lab", (r) => text(r.lab)],
        ["Standing", (r) => text(r.standing ?? r.score)],
        ["API cost", (r) => usd(r.costUsd)],
        ["Plan cost", (r) => usd(r.planCostUsd)],
      ],
    },
  },
  {
    id: "places",
    path: "/places",
    what: "The same models, with their place on each benchmark in the topic.",
    params: [...pickParams, csv],
    start: { topic: "legal", top: "5" },
    fields: [
      ["models", "As in /top"],
      ["benchmarks", "One row per benchmark, with how many models were measured"],
      ["places", "Each model's place on it, by model id. Missing means not measured"],
    ],
  },
  {
    id: "subsidies",
    path: "/subsidies",
    what: "What a dollar buys on every plan, and when each lab reset its limits.",
    params: [csv],
    start: {},
    fields: [
      ["feeUsd", "The monthly fee"],
      ["valuePerDollar", "Dollars of API use that one dollar of the plan buys, with its limits used in full"],
      ["assumed", "Worked out from a similar plan, not measured"],
      ["resets", "Days a lab refilled limits early, with the announcement"],
      ["promotions", "Offers running now"],
    ],
    table: {
      list: (d) =>
        ((d.companies as Row[]) ?? []).flatMap((c) => (c.plans as Row[]).map((p) => ({ company: c.name, ...p }))),
      cols: [
        ["Company", (r) => text(r.company)],
        ["Plan", (r) => text(r.name)],
        ["Monthly", (r) => (r.feeUsd === undefined ? undefined : `$${r.feeUsd}`)],
        ["$1 buys", (r) => (r.valuePerDollar ? `$${r.valuePerDollar}` : undefined)],
      ],
    },
  },
  {
    id: "benchmarks",
    path: "/benchmarks/{id}",
    what: "One benchmark's published scores, best first. Leave out the id for the list of all of them.",
    params: [{ name: "id", kind: "text", path: true, what: "A benchmark's id, such as simplebench." }],
    start: { id: "simplebench" },
    fields: [
      ["score", "As published, in the benchmark's unit"],
      ["ci", "The published range, when there is one"],
      ["costUsd, seconds", "Measured per task, when published"],
      ["source", "The publisher's page for the score"],
      ["version", "Changes when anything here does"],
    ],
    table: {
      list: (d) => (d.scores as Row[]) ?? (d.benchmarks as Row[]) ?? [],
      cols: [
        ["Name", (r) => text(r.name)],
        ["Effort", (r) => text(r.effort)],
        ["Score", (r) => text(r.score)],
        ["Scores", (r) => (typeof r.scores === "number" ? r.scores : undefined)],
        ["Id", (r) => text(r.model ?? r.id)],
      ],
    },
  },
  {
    id: "models",
    path: "/models/{id}",
    what: "One model's scores on every benchmark. Leave out the id for the list of all of them.",
    params: [{ name: "id", kind: "text", path: true, what: "A model's id, such as claude-opus-5.6." }],
    start: { id: "claude-opus-5.6" },
    fields: [
      ["released", "Release date"],
      ["openWeights", "Whether the weights are public"],
      ["scores", "One row per benchmark and reasoning effort"],
      ["version", "Changes when anything here does"],
    ],
    table: {
      list: (d) => (Array.isArray(d.scores) ? (d.scores as Row[]) : ((d.models as Row[]) ?? [])),
      cols: [
        ["Name", (r) => text(r.name)],
        ["Effort", (r) => text(r.effort)],
        ["Score", (r) => (typeof r.score === "number" ? r.score : undefined)],
        ["Released", (r) => text(r.released)],
        ["Id", (r) => text(r.benchmark ?? r.id)],
      ],
    },
  },
  {
    id: "status",
    path: "/status",
    what: "The version of the data. Read this first, and stop if it has not changed.",
    params: [],
    start: {},
    fields: [
      ["version", "Changes when any score does"],
      ["published", "When the data was last published"],
    ],
    note: "When it has changed, read the list and fetch only the items whose own version changed. A webhook saves you the checking.",
  },
];

export const endpoint = (id: string) => ENDPOINTS.find((e) => e.id === id);

/** The address of a call: the path with its id filled in, then the rest as a query. */
export function pathOf(e: Endpoint, values: Record<string, string>): string {
  let path = e.path;
  const q = new URLSearchParams();
  for (const p of e.params) {
    const v = values[p.name]?.trim() ?? "";
    if (p.path) path = v ? path.replace(`{${p.name}}`, encodeURIComponent(v)) : path.replace(`/{${p.name}}`, "");
    else if (v) q.set(p.name, v);
  }
  const query = q.toString().replace(/%2C/g, ",");
  return `/api/v1${path}${query ? `?${query}` : ""}`;
}

export interface Snippet {
  name: string;
  code: string;
}
export function snippets(path: string): Snippet[] {
  const url = `${ORIGIN}${path}`,
    csvOut = path.includes("format=csv");
  return [
    { name: "curl", code: `curl -s "${url}"` },
    {
      name: "Python",
      code: `import requests\n\nr = requests.get("${url}")\n${csvOut ? "print(r.text)" : "data = r.json()"}`,
    },
    {
      name: "JavaScript",
      code: `const r = await fetch("${url}");\n${csvOut ? "const csv = await r.text();" : "const data = await r.json();"}`,
    },
  ];
}

export const EVENTS: [string, string][] = [
  ["leader.changed", "Another model is first on a benchmark"],
  ["benchmark.added", "A new benchmark"],
  ["model.added", "A new model"],
  ["score.added", "A model got a score on a benchmark"],
  ["score.changed", "A score changed, with the old one"],
  ["benchmark.updated", "Anything on a benchmark changed"],
];
export const FILTERS: [string, string][] = [
  ["benchmarks", "Only these benchmark ids"],
  ["models", "Only changes that name these model ids"],
  ["labs", 'Only these labs, such as "anthropic"'],
  ["categories", 'Only benchmarks in these, such as "coding"'],
  ["top", "Only results that place this high, such as 3"],
];
export const WATCHES: { name: string; watch: object }[] = [
  { name: "The top 5 for finance moved", watch: { get: "/top?topic=finance&top=5", fields: ["models/*/rank"] } },
  {
    name: "A task on a model costs less than $1",
    watch: { get: "/top?models=gpt-6.3-astra", fields: ["models/*/costUsd"], below: 1 },
  },
  { name: "A lab reset its limits", watch: { get: "/subsidies", fields: ["resets"] } },
  {
    name: "The Pareto frontier changed",
    watch: { tool: "pareto_frontier", args: { x: "cost" }, fields: ["frontier/*/model"] },
  },
];
export const WATCH_KEYS: [string, string][] = [
  ["get", "Any address of the API, with its parameters"],
  ["tool, args", "Or one of the agent tools, such as rank_models with your own index"],
  ["fields", "Only these fields. Join names with /, name a row by its id, * is any name, ** is any number of steps"],
  ["above, below", "Only when a number crosses this"],
];
export const hookCode = (body: object): Snippet[] => {
  const json = JSON.stringify(body, null, 2);
  return [
    { name: "curl", code: `curl -s ${ORIGIN}/api/v1/webhooks -d '${json}'` },
    {
      name: "Python",
      code: `import requests\n\nhook = requests.post("${ORIGIN}/api/v1/webhooks", json=${json.replace(/\btrue\b/g, "True")}).json()\nprint(hook["id"], hook["secret"])`,
    },
    {
      name: "JavaScript",
      code: `const r = await fetch("${ORIGIN}/api/v1/webhooks", {\n  method: "POST",\n  body: JSON.stringify(${json.replace(/\n/g, "\n  ")}),\n});\nconst { id, secret } = await r.json();`,
    },
  ];
};
export const MESSAGE = {
  type: "data.changed",
  id: "evt_k57a...",
  timestamp: "2026-12-31T17:45:02.000Z",
  version: "fb97a4d645de",
  changes: [
    {
      event: "leader.changed",
      benchmark: "simplebench",
      model: "claude-fable-5.2",
      score: 94.9,
      previousModel: "gemini-4-neon",
      url: `${ORIGIN}/api/v1/benchmarks/simplebench`,
    },
  ],
};
export const VERIFY: Snippet[] = [
  {
    name: "Python",
    code: `from standardwebhooks import Webhook\n\n# Raises an error when the message is not from Priors\nWebhook(SECRET).verify(request.body, request.headers)`,
  },
  {
    name: "JavaScript",
    code: `import { Webhook } from "standardwebhooks";\n\n// Throws when the message is not from Priors\nnew Webhook(SECRET).verify(rawBody, headers);`,
  },
];
export const MANAGE: Snippet[] = [
  { name: "Look", code: `curl -s ${ORIGIN}/api/v1/webhooks/ID \\\n  -H "Authorization: Bearer SECRET"` },
  { name: "Test", code: `curl -s -X POST ${ORIGIN}/api/v1/webhooks/ID/test \\\n  -H "Authorization: Bearer SECRET"` },
  { name: "Delete", code: `curl -s -X DELETE ${ORIGIN}/api/v1/webhooks/ID \\\n  -H "Authorization: Bearer SECRET"` },
];
export const DATASET: Snippet[] = [
  { name: "curl", code: `curl -sL ${ORIGIN}/api/v1/dataset | gunzip > priors.json` },
  {
    name: "Python",
    code: `import gzip, json, requests\n\nr = requests.get("${ORIGIN}/api/v1/dataset")\ndata = json.loads(gzip.decompress(r.content))`,
  },
  { name: "A past day", code: `curl -sL "${ORIGIN}/api/v1/dataset?date=2026-11-01" | gunzip > priors.json` },
];
export const LIMITS =
  "No key. Up to 3,000 requests per 10 minutes. Credit Priors and each benchmark's own publisher: the scores are theirs, and some limit reuse.";
/** Calling a tool without MCP. */
export const HTTP: Snippet[] = [
  {
    name: "Rank",
    code: `curl -s ${ORIGIN}/api/tools/rank_models \\\n  -d '{ "top": 5, "index": { "weights": { "simplebench": 1 } } }'`,
  },
  { name: "List", code: `curl -s ${ORIGIN}/api/tools` },
  {
    name: "Your page",
    code: `curl -s ${ORIGIN}/api/tools/whoami \\\n  -H "Authorization: Bearer $PRIORS_TOKEN" -d '{}'`,
  },
];
