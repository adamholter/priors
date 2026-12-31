import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { readRuntimeFile } from "@/lib/runtime-files";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { TOOLS } from "@/mcp/tools";
import { Call, MakeHook } from "../Call";
import { AllTools, Connect, Terminal, TokenFacts } from "../clients";
import { CopySkill } from "../CopySkill";
import {
  DATASET,
  endpoint,
  EVENTS,
  FILTERS,
  hookCode,
  HTTP,
  MANAGE,
  MESSAGE,
  VERIFY,
  WATCH_KEYS,
  WATCHES,
} from "../content";
import { Code, Json, Rows, Split } from "../parts";
import { TOPICS, topicPath, type Topic } from "../topics";

type Props = { params: Promise<{ topic: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => TOPICS.map((t) => ({ topic: t.id }));
const find = async (params: Props["params"]) => {
  const { topic } = await params;
  return TOPICS.find((t) => t.id === topic) ?? notFound();
};
export async function generateMetadata({ params }: Props) {
  const t = await find(params);
  return pageMeta({
    title: `${t.title} · Docs`,
    description: t.description,
    path: topicPath(t.id),
    image: pageCard(t.card ?? "tools", `${t.title}, in the Priors docs`),
  });
}

/** Argument names from the schema, required ones starred. */
const args = (t: (typeof TOOLS)[number]) => {
  const s = t.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
  return Object.keys(s.properties ?? {})
    .map((k) => ((s.required ?? []).includes(k) ? `${k}*` : k))
    .join(", ");
};
const YOURS = "https://your-server.com/priors";

const BODY: Record<string, (t: Topic) => ReactNode | Promise<ReactNode>> = {
  dataset: ({ title }) => (
    <Split
      title={title}
      lead="Everything in one gzipped JSON file, today or on any day since September 5, 2026."
      side={<Code of={DATASET} />}
    >
      <Rows
        of={[
          ["benchmarks", "Name, unit, category and source"],
          ["models, labs", "Who made what, and when"],
          ["variants", "A model at one reasoning effort. This is what gets ranked"],
          ["observations", "One published score each, with its source"],
          ["estimates", "Priors' own guesses, kept apart from the scores"],
        ]}
      />
    </Split>
  ),
  webhooks: ({ title }) => <MakeHook title={title} />,
  "webhook-events": ({ title }) => (
    <Split
      title={title}
      lead="Leave out events for all of them."
      side={<Code of={hookCode({ url: YOURS, events: ["score.added"], labs: ["anthropic"], top: 3 })} />}
    >
      <Rows of={EVENTS} />
      <h2>Narrow them down</h2>
      <p>A change has to pass every one you give.</p>
      <Rows of={FILTERS} />
    </Split>
  ),
  "webhook-watch": ({ title }) => (
    <Split
      title={title}
      lead="Name any answer of the API, and get each field that changes in it, before and after."
      side={<Code of={hookCode({ url: YOURS, watch: WATCHES.slice(0, 2).map((w) => w.watch) })} />}
    >
      <Rows of={WATCH_KEYS} />
      <p>
        Up to 20 per webhook. The reply says how many fields each one matches now, so a typo shows up as 0. We read each
        again after every publish, and once an hour. If you give <code>watch</code> without <code>events</code>, you get
        only the watches.
      </p>
    </Split>
  ),
  "webhook-message": ({ title }) => (
    <Split
      title={title}
      lead="One POST per publish, within a few minutes, with every change you asked for. Each watch sends its own."
      side={
        <>
          <div className="dx-answer">
            <div className="dx-code-bar">
              <span>Message</span>
            </div>
            <Json data={MESSAGE} />
          </div>
          <Code of={VERIFY} />
        </>
      }
    >
      <p>
        A watch sends <code>watch.changed</code>. Each of its changes has a <code>field</code>, and the value{" "}
        <code>before</code> and <code>after</code>.
      </p>
      <h2>Check that it came from Priors</h2>
      <p>
        Messages are signed in the{" "}
        <a className="underline" href="https://www.standardwebhooks.com">
          Standard Webhooks
        </a>{" "}
        format, which has a library for most languages. The headers are <code>webhook-id</code>,{" "}
        <code>webhook-timestamp</code> and <code>webhook-signature</code>, and the key is your secret.
      </p>
      <h2>If your server is down</h2>
      <p>
        Answer with a 2xx status within 10 seconds. Otherwise we send the message again after 1 minute, 10 minutes, 1
        hour, 6 hours and 24 hours, with the same <code>webhook-id</code>. After 5 days of failures the webhook is
        paused, and a test your server accepts turns it back on. Answer 410 to remove it.
      </p>
    </Split>
  ),
  "webhook-manage": ({ title }) => (
    <Split title={title} lead="With the id and secret you saved.">
      <Code of={MANAGE} />
    </Split>
  ),
  agents: ({ title }) => (
    <Split
      title={title}
      lead={`${TOOLS.length} tools: the best model for a job, any ranking, what plans are worth, charts and webhooks.`}
    >
      <Connect />
    </Split>
  ),
  tools: ({ title }) => (
    <Split title={title}>
      <AllTools
        tools={TOOLS.map((t) => ({ name: t.name, description: t.description, args: args(t), write: !!t.write }))}
      />
    </Split>
  ),
  skill: async ({ title }) => {
    const md = (await readRuntimeFile("public/skill/SKILL.md")).toString("utf8");
    return (
      <Split
        title={title}
        lead="One short file that teaches your agent when to use Priors and how. An agent with the MCP server already has it, as the tool guide."
      >
        <CopySkill md={md} />
        <Rows
          of={[
            ["Claude Code", ".claude/skills/priors/SKILL.md"],
            ["Codex", ".codex/skills/priors/SKILL.md"],
            ["Others", ".agents/skills/priors/SKILL.md"],
          ]}
        />
        <p>
          Then ask for things like “Which model is best for legal work under $2 a task?”, “Add Vending-Bench 2 to my
          agentic index” or “Make my page&rsquo;s accent color terracotta”. To change your page it needs{" "}
          <Link className="underline" href={topicPath("token")}>
            your token
          </Link>
          .
        </p>
        <details className="dx-fold-text">
          <summary className="disclosure disclosure-inline">Read the skill</summary>
          <pre className="dx-skill">{md}</pre>
        </details>
      </Split>
    );
  },
  token: ({ title }) => (
    <Split title={title}>
      <TokenFacts />
    </Split>
  ),
  terminal: ({ title }) => (
    <Split title={title} lead="The same tools as one command. One file, no dependencies, Node 18 or newer.">
      <Terminal />
    </Split>
  ),
  http: ({ title }) => (
    <Split
      title={title}
      lead="Any tool takes a POST. Use these to rank models under your own mix of benchmarks."
      side={<Code of={HTTP} />}
    >
      <p>
        <code>GET /api/tools</code> lists every tool with its JSON schema. Failures come back as{" "}
        <code>{`{ "error": "..." }`}</code> with the right status. For MCP itself, <code>POST /mcp</code>.
      </p>
      <h2>
        The <code>index</code> argument
      </h2>
      <p>Most of the tools that rank take one. Leave it out for the default.</p>
      <Rows
        of={[
          ["@handle", "A published page, with its own imported benchmarks. @handle/index-id for one of its tabs"],
          ["A link", "Any mypriors.com link to a ranking"],
          ["An object", '{ "weights": { "simplebench": 3, "arc-agi-3": 1 }, "strictness": 80 }'],
        ]}
      />
      <h2>What the numbers are</h2>
      <p>
        Scores come back as published. <code>measuredShare</code> says how much of an index score is measured, and the
        rest is estimated. Cost is the measured cost of a task, never a token price. Only tools that need your token
        save anything to your page.
      </p>
    </Split>
  ),
  import: ({ title }) => (
    <Split title={title}>
      <p>
        Paste the results as JSON, or have your agent write the file with the{" "}
        <Link className="underline" href={topicPath("skill")}>
          skill
        </Link>
        . Signed in, the benchmark joins your page. Without an account it stays in this browser.
      </p>
      <p className="dx-links">
        <Link href="/import">Import a benchmark</Link>
        <Link href="/request?kind=benchmark">Ask for it to be added for everyone</Link>
      </p>
    </Split>
  ),
  export: ({ title }) => (
    <Split title={title}>
      <p>
        Every chart has an export button. PNG and SVG give the picture, CSV and JSON the numbers behind it. Any command
        in the{" "}
        <Link className="underline" href={topicPath("terminal")}>
          terminal
        </Link>{" "}
        prints JSON with <code>--json</code>.
      </p>
    </Split>
  ),
};

export default async function DocsTopic({ params }: Props) {
  const t = await find(params);
  if (endpoint(t.id)) return <Call key={t.id} id={t.id} title={t.title} />;
  return BODY[t.id](t);
}
