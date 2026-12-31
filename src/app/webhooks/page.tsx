import Link from "next/link";
import type { ReactNode } from "react";
import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { pageCard, pageMeta, SITE_URL } from "@/lib/site-meta";
import { CopyBlock } from "../cli/CopyBlock";
import "../tools/tools.css";

export const metadata = pageMeta({
  title: "Webhooks",
  description:
    "Get a message on your own server when AI benchmark scores, leaders or models change on Priors. Free, with no key and no account.",
  path: "/webhooks",
  image: pageCard("webhooks", "Priors webhooks: a message when a benchmark changes"),
});

const HOOKS = `${SITE_URL}/api/v1/webhooks`;
const CREATE = `curl -s ${HOOKS} -d '{
  "url": "https://your-server.com/priors",
  "events": ["leader.changed", "benchmark.added"]
}'`;
const MESSAGE = `{
  "type": "data.changed",
  "id": "evt_k57a...",
  "timestamp": "2026-12-31T17:45:02.000Z",
  "date": "2026-12-31",
  "version": "fb97a4d645de",
  "changes": [
    {
      "event": "leader.changed",
      "benchmark": "simplebench",
      "benchmarkName": "SimpleBench",
      "model": "claude-fable-5.2",
      "modelName": "Fable 5.2",
      "score": 94.9,
      "place": 1,
      "previousModel": "gemini-4-neon",
      "url": "${SITE_URL}/api/v1/benchmarks/simplebench"
    }
  ]
}`;
const WATCH = `curl -s ${HOOKS} -d '{
  "url": "https://your-server.com/priors",
  "watch": [
    { "get": "/top?topic=finance&top=5", "fields": ["models/*/rank"] },
    { "get": "/top?models=gpt-6.3-astra",
      "fields": ["models/*/costUsd"], "below": 1 },
    { "get": "/subsidies", "fields": ["resets"] },
    { "tool": "pareto_frontier", "args": { "x": "cost" },
      "fields": ["frontier/*/model"] }
  ]
}'`;
const WATCH_MESSAGE = `{
  "type": "watch.changed",
  "watch": { "get": "/api/v1/top?topic=finance&top=5" },
  "url": "${SITE_URL}/api/v1/top?topic=finance&top=5",
  "changes": [
    { "field": "models/MODEL_ID/rank", "before": 3, "after": 2 }
  ],
  ...
}`;
const MANAGE = `# Look at it, send a test, or remove it
curl -s ${HOOKS}/ID -H "Authorization: Bearer SECRET"
curl -s -X POST ${HOOKS}/ID/test -H "Authorization: Bearer SECRET"
curl -s -X DELETE ${HOOKS}/ID -H "Authorization: Bearer SECRET"`;
const FILTERS: [string, string][] = [
  ["benchmarks", "Benchmark ids. Only changes on these"],
  ["models", "Model ids. Only scores and leaders that name one of these"],
  ["labs", 'Lab ids, such as "anthropic". Only their new models, scores and leaders'],
  ["categories", 'Such as "coding". Only benchmarks in these'],
  ["top", "A number, such as 3. Only results that place this high"],
];
const WATCH_KEYS: [string, string][] = [
  [
    "get",
    "An address of the API with its parameters: /top, /places, /subsidies, /benchmarks, /models, one benchmark or model, /status, or /api/plan-prices",
  ],
  ["tool, args", "Or one of the tools, such as rank_models with your own index"],
  [
    "fields",
    "Only these fields. Join the names with /, and name a row of a list by its id. * is any name, and ** any number of steps",
  ],
  ["above, below", "Only when a number crosses this"],
];
const EVENTS: [string, string][] = [
  ["benchmark.added", "A new benchmark"],
  ["benchmark.updated", "Anything on a benchmark changed, with its new version and address"],
  ["model.added", "A new model"],
  ["score.added", "A model got a score on a benchmark"],
  ["score.changed", "A score changed, with the old one"],
  ["leader.changed", "Another model is first on a benchmark"],
];

const C = ({ children }: { children: ReactNode }) => <code className="mono text-ink">{children}</code>;
const Rows = ({ rows }: { rows: [string, string][] }) => (
  <dl className="tools-api">
    {rows.map(([name, what]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{what}</dd>
      </div>
    ))}
  </dl>
);
const Part = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="tools-panel">
    <h2>{title}</h2>
    {children}
  </section>
);

/** How the webhooks at `/api/v1/webhooks` work. The rules are in `convex/webhookRules.ts`. */
export default function WebhooksPage() {
  return (
    <PageTransition>
      <Stage
        title="Webhooks"
        lead="Give us an address, and we send it a message when something changes, so you don't have to keep checking. Free, with no key and no account."
        back={{ href: "/tools", label: "Tools" }}
      >
        <div className="tools">
          <Part id="create" title="Make one">
            <p>
              Only <C>url</C> is required. It has to be a public https address, and it gets a test message that it must
              answer with a 2xx status. The reply to this command holds an <C>id</C> and a <C>secret</C>. Save the
              secret, because it is shown once.
            </p>
            <div className="tools-term">
              <CopyBlock label="New leaders, new benchmarks" text={CREATE} />
            </div>
          </Part>
          <Part id="events" title="Events">
            <p>
              Leave out <C>events</C> for all of them.
            </p>
            <Rows rows={EVENTS} />
            <p>These narrow them down. A change has to pass every one you give.</p>
            <Rows rows={FILTERS} />
          </Part>
          <Part id="watch" title="Watch anything else">
            <p>
              Name any answer of the{" "}
              <Link className="underline" href="/tools#api">
                API
              </Link>
              , and you get a message with each field that changed in it, before and after. This is how to hear that the
              top 5 for finance moved, a task on a model got cheaper than $1, a lab reset its limits, or the Pareto
              frontier changed. The reply shows how many fields each watch matches now, so a typo shows up as 0.
            </p>
            <div className="tools-term">
              <CopyBlock label="Four watches" text={WATCH} />
              <CopyBlock label="What one sends" text={WATCH_MESSAGE} />
            </div>
            <Rows rows={WATCH_KEYS} />
            <p>
              Up to 20 per webhook. We read each one again after every publish, and once an hour. If you give{" "}
              <C>watch</C> without <C>events</C>, you get only the watches.
            </p>
          </Part>
          <Part id="message" title="What you get">
            <p>
              One POST per publish, within a few minutes, with every change you asked for. Each watch sends its own.
            </p>
            <div className="tools-term">
              <CopyBlock label="Example" text={MESSAGE} />
            </div>
          </Part>
          <Part id="verify" title="Check it came from us">
            <p>
              Messages are signed in the{" "}
              <a className="underline" href="https://www.standardwebhooks.com">
                Standard Webhooks
              </a>{" "}
              format, which has a library for most languages. The headers are <C>webhook-id</C>,{" "}
              <C>webhook-timestamp</C> and <C>webhook-signature</C>, and the key is your secret.
            </p>
          </Part>
          <Part id="retries" title="If your server is down">
            <p>
              Answer with a 2xx status within 10 seconds. Otherwise we send the message again after 1 minute, 10
              minutes, 1 hour, 6 hours and 24 hours, always with the same <C>webhook-id</C>. After 5 days of failures
              the webhook is paused, and a test your server accepts turns it back on. Answer 410 to remove it.
            </p>
          </Part>
          <Part id="manage" title="Manage it">
            <div className="tools-term">
              <CopyBlock label="With the id and secret you saved" text={MANAGE} />
            </div>
          </Part>
        </div>
      </Stage>
    </PageTransition>
  );
}
