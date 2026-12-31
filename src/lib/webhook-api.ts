import "server-only";
import { ConvexHttpClient } from "convex/browser";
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
  docs: `${SITE_URL}/webhooks`,
  about:
    "Priors sends a POST to your address when the data changes, so you do not have to poll. One message per publish, with every change you asked for.",
  create: `POST ${WEBHOOKS_URL} with {"url": "https://...", "events": [...], "benchmarks": [ids], "models": [ids]}. Only url is required. Your address gets a test message (type "ping") and has to answer 2xx. The answer holds an id and a secret, shown once.`,
  manage: `With "Authorization: Bearer <secret>": GET or DELETE ${WEBHOOKS_URL}/{id}, and POST ${WEBHOOKS_URL}/{id}/test.`,
  events: {
    "benchmark.added": "A new benchmark.",
    "benchmark.updated": "Anything on a benchmark's page changed. `version` is its new version, `url` its new JSON.",
    "model.added": "A new model.",
    "score.added": "A model's first score on a benchmark that was already here.",
    "score.changed": "A published score changed; `previousScore` is the old one.",
    "leader.changed": "Another model is now first on a benchmark; `previousModel` was first before.",
  } satisfies Record<(typeof WEBHOOK_EVENTS)[number], string>,
  filters:
    "With `benchmarks`, only changes on those benchmarks. With `models`, only score and leader changes that name one of those models.",
  verify:
    "Messages are signed as standardwebhooks.com describes: webhook-id, webhook-timestamp and webhook-signature, with your secret. A repeat of a message has the same webhook-id.",
  retries:
    "Answer 2xx within 10 seconds. Otherwise the message is sent again after 1 minute, 10 minutes, 1 hour, 6 hours and 24 hours. Answer 410 to remove the webhook. One that has failed for 5 days is paused; a test your address accepts turns it back on.",
};
