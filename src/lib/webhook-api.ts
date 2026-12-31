import "server-only";
import { ConvexHttpClient } from "convex/browser";
import { WATCH_TOOLS } from "../../convex/watchRules";
import { WEBHOOK_EVENTS } from "../../convex/webhookRules";
import { SITE_URL } from "@/lib/site-meta";

/** What the `/api/v1/webhooks` routes share. The webhooks themselves live in Convex (`convex/webhooks.ts`). */
export const WEBHOOKS_URL = `${SITE_URL}/api/v1/webhooks`;
export const say = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
export const closed = () => say({ error: "Webhooks are not available right now. Try again in a minute." }, 503);
export const unknown = () => say({ error: "No webhook with that id and secret." }, 404);
export const backend = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  return url ? new ConvexHttpClient(url) : null;
};
export const bearer = (req: Request) => req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";

export const HOW = {
  docs: `${SITE_URL}/docs/webhooks`,
  about:
    "Priors sends a POST to your address when the data changes, so you do not have to poll. One message per publish, with every change you asked for.",
  create: `POST ${WEBHOOKS_URL} with {"url": "https://...", "events": [...], "watch": [...]}. Only url is required, and without events or watch you get every event. Your address gets a test message (type "ping") and has to answer 2xx. The answer holds an id and a secret, shown once.`,
  manage: `With "Authorization: Bearer <secret>": GET or DELETE ${WEBHOOKS_URL}/{id}, and POST ${WEBHOOKS_URL}/{id}/test.`,
  events: {
    "benchmark.added": "A new benchmark.",
    "benchmark.updated": "Anything on a benchmark's page changed. `version` is its new version, `url` its new JSON.",
    "model.added": "A new model.",
    "score.added": "A model's first score on a benchmark that was already here.",
    "score.changed": "A published score changed; `previousScore` is the old one.",
    "leader.changed": "Another model is now first on a benchmark; `previousModel` was first before.",
  } satisfies Record<(typeof WEBHOOK_EVENTS)[number], string>,
  filters: {
    benchmarks: "Ids. Only changes on these benchmarks.",
    models: "Ids. Only score and leader changes that name one of these models.",
    labs: 'Ids such as "anthropic". Only new models, scores and leader changes from these labs.',
    categories: 'Such as "coding". Only changes on benchmarks in these categories.',
    top: "A number. Only results that place this high on their benchmark.",
  },
  watch: {
    about:
      "For anything the events do not cover. Name an answer of the API and you get a watch.changed message with each field that changed, before and after. Up to 20 per webhook. We read it again after every publish, and once an hour.",
    get: "/top, /places, /subsidies, /benchmarks, /benchmarks/{id}, /models, /models/{id} or /status, with any of its parameters, or /api/plan-prices.",
    tool: `Instead of get: ${WATCH_TOOLS.join(", ")}, with args. They are described at ${SITE_URL}/api/tools`,
    fields:
      'Only these fields. A field is its keys joined with "/", and a row of a list goes by its id: "models/gpt-6.3-astra/costUsd". * is any name, ** any number of steps.',
    above: "Only when a number goes from this or lower to higher.",
    below: "Only when a number goes from this or higher to lower.",
    examples: [
      { get: "/top?topic=finance&top=5", fields: ["models/*/rank"] },
      { get: "/top?models=gpt-6.3-astra", fields: ["models/*/costUsd"], below: 1 },
      { get: "/subsidies", fields: ["resets", "companies/openai/plans/*/valuePerDollar"] },
      { tool: "pareto_frontier", args: { x: "cost" }, fields: ["frontier/*/model"] },
    ],
  },
  verify:
    "Messages are signed as standardwebhooks.com describes: webhook-id, webhook-timestamp and webhook-signature, with your secret. A repeat of a message has the same webhook-id.",
  retries:
    "Answer 2xx within 10 seconds. Otherwise the message is sent again after 1 minute, 10 minutes, 1 hour, 6 hours and 24 hours. Answer 410 to remove the webhook. One that has failed for 5 days is paused; a test your address accepts turns it back on.",
};
