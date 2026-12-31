import { api } from "../../convex/_generated/api";
import { WATCH_TOOLS } from "../../convex/watchRules";
import { WEBHOOK_EVENTS } from "../../convex/webhookRules";
import { loadSnapshot } from "@/data/load";
import type { Snapshot } from "@/data/types";
import { TOP_HELP } from "@/lib/api-top";
import { modelAvailability } from "@/lib/model-availability";
import { answer, API_URL } from "@/lib/public-api";
import { SITE_URL } from "@/lib/site-meta";
import { ToolError } from "./index-ref";
import type { Tool } from "./tools";

/** The public API (`/api/v1`), plans, webhooks and the skill's guides as tools, so an agent with only the MCP server has all of Priors. */

const str = (description: string) => ({ type: "string", description });
const ids = (description: string) => ({ type: "array", items: { type: "string" }, description });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const MAX_ANSWER = 120_000;
const now = async (): Promise<Snapshot> => {
  const s = await loadSnapshot();
  if (!s) throw new ToolError("The data is not available right now. Try again in a minute.", 503);
  return s;
};

async function read(path: string[], query = new URLSearchParams()): Promise<object> {
  const found = answer(await now(), path, query);
  if ("error" in found) throw new ToolError(found.error, found.status);
  if ("redirect" in found)
    return { file: found.redirect, note: "Gzipped JSON. Download it instead of reading it here." };
  if ("csv" in found) return { csv: found.csv };
  return found.body;
}

const TOP_ARGS = {
  topic: str(TOP_HELP.topic),
  top: { type: "number", description: TOP_HELP.top },
  models: ids("Exactly these model ids instead."),
  maxCost: { type: "number", description: TOP_HELP.maxCost },
  open: { type: "boolean", description: "Open-weight models only." },
  older: { type: "boolean", description: "Include models a newer version has replaced." },
  sort: { type: "string", enum: ["rank", "cost", "planCost", "speed"], description: TOP_HELP.sort },
};
const topQuery = (a: Record<string, unknown>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(a)) {
    if (v === undefined || v === null || v === false || v === "") continue;
    q.set(k, v === true ? "1" : Array.isArray(v) ? v.join(",") : String(v));
  }
  return q;
};

const GUIDES = {
  start: "SKILL",
  data: "data",
  add_benchmark: "benchmark",
  edit_page: "page",
  benchmark_page: "benchmark-page",
} as const;

interface Plans {
  companies: {
    id: string;
    name: string;
    defaultPlan: string;
    plans: { name: string; models: { id: string; name: string }[] }[];
  }[];
  promotions: object[];
  resets: { id: string; plan: string; events: { id: string }[] }[];
}
const plans = async () => (await read(["subsidies"])) as Plans & { fields: object; sources: object };
const has = (text: string, want: unknown) => text.toLowerCase().includes(String(want).trim().toLowerCase());

const HOOK_ID = { id: str("The webhook's id."), secret: str("Its secret, from when it was made.") };
async function hookCall<T>(run: (convex: import("convex/browser").ConvexHttpClient) => Promise<T>): Promise<T> {
  // Loaded when used: these files only run on a server, and the tool list is also read by pages and tests.
  const { backend } = await import("@/lib/webhook-api"),
    convex = backend();
  if (!convex) throw new ToolError("Webhooks are not available right now. Try again in a minute.", 503);
  return run(convex);
}
const NO_HOOK = "No webhook with that id and secret.";

export const apiTools: Tool[] = [
  {
    name: "guide",
    description:
      "How to do things with Priors, step by step: read it before the first task of its kind. start: what Priors can do and which tool or page fits. data: getting data out, the API and the dataset. add_benchmark: adding a benchmark to a page. edit_page: indices, sections and themes. benchmark_page: a page for a benchmark the user made. webhooks: being told about changes.",
    inputSchema: obj({ topic: { type: "string", enum: [...Object.keys(GUIDES), "webhooks"] } }, ["topic"]),
    async run(a) {
      if (a.topic === "webhooks") return (await import("@/lib/webhook-api")).HOW;
      const file = GUIDES[a.topic as keyof typeof GUIDES];
      if (!file) throw new ToolError(`topic must be one of: ${Object.keys(GUIDES).join(", ")}, webhooks.`);
      const res = await fetch(`${SITE_URL}/skill/${file}.md`);
      if (!res.ok) throw new ToolError(`Read it at ${SITE_URL}/skill/${file}.md`, 503);
      return { guide: await res.text() };
    },
  },
  {
    name: "top_models",
    description:
      'The best models for a kind of work, such as finance, legal, medical, coding or math, with what a task costs on each at API prices and on the lab\'s plan. Use this for "which model should I use for X". rank_models ranks under a whole index instead.',
    inputSchema: obj(TOP_ARGS),
    run: (a) => read(["top"], topQuery(a)),
  },
  {
    name: "model_places",
    description:
      "Where models place on every benchmark in some topics: one row per benchmark, with each model's place among all models measured there.",
    inputSchema: obj(TOP_ARGS),
    run: (a) => read(["places"], topQuery(a)),
  },
  {
    name: "plan_subsidies",
    description:
      "Subscription plans (Claude Max, ChatGPT Pro, Cursor and others): the monthly fee, and how many dollars of API use one dollar of the plan buys when its limits are used in full, per plan and model. Without a filter: every company's default plan. Give company, plan or model for the detail.",
    inputSchema: obj({
      company: str("Such as OpenAI."),
      plan: str("Words in the plan's name, such as Max 5x."),
      model: str("A model's name or id: the plans that sell it."),
    }),
    async run(a) {
      const { companies, promotions, fields, sources } = await plans(),
        filtered = a.company || a.plan || a.model;
      const list = companies
        .filter((c) => !a.company || has(`${c.id} ${c.name}`, a.company))
        .map((c) => ({
          ...c,
          plans: c.plans
            .filter((p) => (filtered ? !a.plan || has(p.name, a.plan) : p.name === c.defaultPlan))
            .map((p) => ({
              ...p,
              models: p.models.filter((m) => (filtered ? !a.model || has(`${m.id} ${m.name}`, a.model) : false)),
            }))
            .filter((p) => !a.model || p.models.length)
            .map(({ models, ...p }) => (filtered ? { ...p, models } : p)),
        }))
        .filter((c) => c.plans.length);
      if (!list.length)
        throw new ToolError(`No plan matches. Companies: ${companies.map((c) => c.name).join(", ")}.`, 404);
      return { page: `${SITE_URL}/subsidies`, sources, fields, companies: list, promotions };
    },
  },
  {
    name: "limit_resets",
    description:
      "When Anthropic, OpenAI and Google refilled everyone's plan limits early, newest first, with the announcement, and promotions running now.",
    inputSchema: obj({
      lab: str("anthropic, openai or google."),
      days: { type: "number", description: "How far back. Default 30." },
    }),
    async run(a) {
      const { resets, promotions } = await plans(),
        days = a.days === undefined ? 30 : Number(a.days);
      if (!(days > 0)) throw new ToolError("days must be a number above 0.");
      const from = new Date(Date.parse((await now()).generatedAt) - days * 86_400_000).toISOString(),
        labs = resets.filter((r) => !a.lab || r.id === String(a.lab).toLowerCase());
      if (!labs.length) throw new ToolError(`lab must be one of: ${resets.map((r) => r.id).join(", ")}.`);
      return { days, resets: labs.map((r) => ({ ...r, events: r.events.filter((e) => e.id >= from) })), promotions };
    },
  },
  {
    name: "where_to_use",
    description:
      "Where a model can be used: the API providers serving it, with price, speed and uptime, and the subscription plans that include it.",
    inputSchema: obj({ model: str("Model name or id.") }, ["model"]),
    async run(a) {
      const s = await now(),
        { resolveModel } = await import("@/agent/resolve"),
        id = resolveModel(s, String(a.model ?? "")),
        m = id && s.models.find((x) => x.id === id);
      if (!m) throw new ToolError(`Unknown model "${a.model}". Use list_models to find its id.`, 404);
      const found = modelAvailability(s, m.id);
      return {
        ...{ model: m.name, modelId: m.id, page: `${SITE_URL}/models/${encodeURIComponent(m.id)}` },
        providers: found?.providers ?? [],
        plans: (found?.plans ?? []).map(({ ratio, ...p }) => ({
          ...p,
          ...(ratio ? { valuePerDollar: +(1 / ratio).toPrecision(4) } : {}),
        })),
        units: "input and output are US dollars per million tokens, speed is tokens per second, ttft is seconds.",
      };
    },
  },
  {
    name: "read_api",
    description: `Read any address of the public API as JSON, such as "/benchmarks/simplebench", "/models/gpt-6.3-astra", "/top?topic=legal" or "/status". "/" lists them all. For code that runs without you, give the user the address itself (${API_URL}/...): it is free and needs no key.`,
    inputSchema: obj({ path: str('What follows /api/v1, such as "/benchmarks/simplebench".') }, ["path"]),
    async run(a) {
      const url = new URL(String(a.path ?? "/").replace(/^(https:\/\/mypriors\.com)?(\/api\/v1)?\/*/, "/"), SITE_URL),
        path = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      if (path[0] === "webhooks")
        throw new ToolError("Use create_webhook, get_webhook, test_webhook and delete_webhook.");
      const body = await read(path, url.searchParams);
      if (JSON.stringify(body).length > MAX_ANSWER)
        throw new ToolError(
          `That answer is too long to read here. Fetch ${API_URL}${url.pathname}${url.search} with code, or use list_benchmarks or list_models.`,
        );
      return body;
    },
  },
  {
    name: "create_webhook",
    changes: true,
    description:
      "Have Priors send a POST to the user's server when something changes, instead of checking on a schedule. Free, no token. Only when the user asked for it and has a public https address that answers 2xx. Give events, watch, or both. Tell the user the id and secret in the answer: the secret is shown once.",
    inputSchema: obj(
      {
        url: str("Where to send messages. It gets a test message right away."),
        events: {
          type: "array",
          items: { type: "string", enum: [...WEBHOOK_EVENTS] },
          description: "Leave out both events and watch for all of these.",
        },
        benchmarks: ids("Only events on these benchmark ids."),
        models: ids("Only events that name these model ids."),
        labs: ids('Only events about these labs, such as "anthropic".'),
        categories: ids('Only events on benchmarks in these categories, such as "coding".'),
        top: { type: "number", description: "Only results that place this high." },
        watch: {
          type: "array",
          description:
            "Follow any answer of the API and get each field that changes. The reply says how many fields each one matches now: 0 means a mistake in fields.",
          items: obj({
            get: str('An address, such as "/top?topic=finance&top=5" or "/subsidies".'),
            tool: { type: "string", enum: [...WATCH_TOOLS], description: "Or a tool of this server." },
            args: { type: "object", description: "The tool's arguments." },
            fields: ids(
              'Only these fields: keys joined with "/", a row of a list by its id, * for any name, ** for any number of steps. Such as "models/*/rank".',
            ),
            above: { type: "number", description: "Only when a number rises past this." },
            below: { type: "number", description: "Only when a number falls past this." },
          }),
        },
      },
      ["url"],
    ),
    async run(a, env) {
      if (!env.headers) throw new ToolError("Webhooks can only be made over HTTP.", 503);
      const { createWebhook } = await import("@/lib/webhook-create"),
        made = await createWebhook(env.headers, a);
      if (!made.ok) throw new ToolError(made.error, made.status);
      return { ...made.webhook, docs: `${SITE_URL}/docs/webhooks` };
    },
  },
  {
    name: "get_webhook",
    description: "A webhook as it stands: what it is for, whether it is paused, and how the last message went.",
    inputSchema: obj(HOOK_ID, ["id", "secret"]),
    async run(a) {
      const hook = await hookCall((c) => c.query(api.webhooks.get, { id: String(a.id), secret: String(a.secret) }));
      if (!hook) throw new ToolError(NO_HOOK, 404);
      return hook;
    },
  },
  {
    name: "test_webhook",
    changes: true,
    description: "Send a webhook a test message. One that its address accepts also turns a paused webhook back on.",
    inputSchema: obj(HOOK_ID, ["id", "secret"]),
    async run(a) {
      const r = await hookCall((c) => c.action(api.webhooks.test, { id: String(a.id), secret: String(a.secret) }));
      if (!r.ok) throw new ToolError(r.error, r.status);
      return r.webhook;
    },
  },
  {
    name: "delete_webhook",
    changes: true,
    description: "Remove a webhook. Its messages stop at once.",
    inputSchema: obj(HOOK_ID, ["id", "secret"]),
    async run(a) {
      const gone = await hookCall((c) =>
        c.mutation(api.webhooks.remove, { id: String(a.id), secret: String(a.secret) }),
      );
      if (!gone) throw new ToolError(NO_HOOK, 404);
      return { ok: true };
    },
  },
];
