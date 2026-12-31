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
      "previousModel": "gemini-4-neon",
      "url": "${SITE_URL}/api/v1/benchmarks/simplebench"
    }
  ]
}`;
const MANAGE = `# Look at it, send a test, or remove it
curl -s ${HOOKS}/ID -H "Authorization: Bearer SECRET"
curl -s -X POST ${HOOKS}/ID/test -H "Authorization: Bearer SECRET"
curl -s -X DELETE ${HOOKS}/ID -H "Authorization: Bearer SECRET"`;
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
              Leave out <C>events</C> for all of them. Add <C>benchmarks</C> or <C>models</C>, lists of ids, for only
              those.
            </p>
            <Rows rows={EVENTS} />
          </Part>
          <Part id="message" title="What you get">
            <p>One POST per publish, within a few minutes, with every change you asked for.</p>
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
