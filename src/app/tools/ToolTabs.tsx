"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import {
  IconApi,
  IconDownload,
  IconFileUpload,
  IconPlugConnected,
  IconSparkles,
  IconTerminal2,
} from "@tabler/icons-react";
import { CopyBlock } from "../cli/CopyBlock";

const ORIGIN = "https://mypriors.com";
interface Part {
  id: string;
  name: string;
  icon: typeof IconDownload;
  text: ReactNode;
  /** The addresses under `/api/v1`, with what each returns. */ list?: [string, string][];
  /** What `/top` and `/places` take. */ params?: [string, string][];
  note?: string;
  blocks?: { label: string; code: string }[];
  links: ReactNode;
}
const parts = (tools: number): Part[] => [
  {
    id: "skill",
    name: "Agent skill",
    icon: IconSparkles,
    text: "One file you give to Claude Code, Codex or any agent that reads skill files. It teaches the agent how to pick a model or a plan, how to pull data out of Priors, how to be told when it changes, how to add a benchmark to your page and how to edit the page when you ask. It is short, and fetches the detail for a task only when it needs it.",
    blocks: [{ label: "Raw file", code: `curl -s ${ORIGIN}/skill/SKILL.md` }],
    links: (
      <>
        <Link href="/skill">Get the skill</Link>
        <a href="/skill/SKILL.md">Raw file</a>
      </>
    ),
  },
  {
    id: "mcp",
    name: "MCP server",
    icon: IconPlugConnected,
    text: (
      <>
        A hosted server at <code className="mono text-ink break-all">{ORIGIN}/mcp</code> with {tools} tools: the best
        model for a job, any ranking or benchmark, what plans are worth, charts and webhooks. Nothing to install.
        Reading is public, and the tools that change your page ask for your agent token.
      </>
    ),
    blocks: [{ label: "Claude Code", code: `claude mcp add --transport http priors ${ORIGIN}/mcp` }],
    links: <Link href="/cli#mcp">Other clients and all {tools} tools</Link>,
  },
  {
    id: "cli",
    name: "CLI",
    icon: IconTerminal2,
    text: "The same tools in a terminal. One file, no dependencies, Node 18 or newer.",
    blocks: [
      { label: "Install", code: `curl -fsSL ${ORIGIN}/install.sh | sh` },
      { label: "Try it", code: `priors rank --top 10\npriors model "opus 5.5"` },
    ],
    links: <Link href="/cli#cli">Every command</Link>,
  },
  {
    id: "import",
    name: "Import a benchmark",
    icon: IconFileUpload,
    text: (
      <>
        Add a benchmark Priors does not have and weight it like any other. Signed in, it joins your page; without an
        account it stays in this browser. Paste the results as JSON on the import page, have your agent produce the file
        with the skill, or run <code className="mono text-ink">priors import mybench.json</code>.
      </>
    ),
    links: (
      <>
        <Link href="/import">Import a benchmark</Link>
        <Link href="/request?kind=benchmark">Ask for it to be added for everyone</Link>
      </>
    ),
  },
  {
    id: "api",
    name: "API",
    icon: IconApi,
    text: (
      <>
        Every benchmark, model and published score as JSON. No key and no sign-in. If you scrape these pages, read this
        instead: ask for <code className="mono text-ink">/status</code> first, and when its{" "}
        <code className="mono text-ink">version</code> has changed, fetch only the benchmarks or models whose own{" "}
        <code className="mono text-ink">version</code> changed. Scores update through the day, and a{" "}
        <Link href="/webhooks">webhook</Link> can tell you when.
      </>
    ),
    list: [
      ["/top?topic=finance,coding", "The 10 best models for those topics, with what a task costs on each"],
      ["/places?topic=finance,coding", "Each of those models' place on every benchmark in the topics"],
      ["/subsidies", "What a dollar buys on every subscription plan, and every limit reset"],
      ["/status", "The date and version of the data"],
      ["/benchmarks", "Every benchmark, with its version and number of scores"],
      ["/benchmarks/{id}", "One benchmark's scores, best first, with cost, time and source"],
      ["/models", "Every model, with its lab and release date"],
      ["/models/{id}", "One model's scores on every benchmark"],
      ["/dataset", "The whole dataset, gzipped"],
      ["/dataset?date=2026-11-01", "The same as it was on a past day"],
      ["/webhooks", "Get a message when something changes, instead of checking"],
    ],
    params: [
      ["topic", "finance, legal, medical, coding, math, science or any other category, or a word to search for"],
      ["top", "How many models, up to 50"],
      ["models", "These model ids instead of the top ones"],
      ["maxCost", "The most a task may cost, in dollars at API prices"],
      ["open=1", "Open-weight models only"],
      ["older=1", "Include models a newer version has replaced"],
      ["sort", "cost, planCost or speed, to reorder the top models"],
      ["format=csv", "CSV instead of JSON, on /subsidies too"],
    ],
    blocks: [
      {
        label: "Pick a model",
        code: `# Top 10 for finance and coding: one row per benchmark, one column per model\ncurl -s "${ORIGIN}/api/v1/places?topic=finance,coding&format=csv"\n\n# The 10 best coding models, cheapest first\ncurl -s "${ORIGIN}/api/v1/top?topic=coding&sort=cost&format=csv"`,
      },
      {
        label: "Read the scores",
        code: `curl -s ${ORIGIN}/api/v1/status\ncurl -s ${ORIGIN}/api/v1/benchmarks/terminal-bench-4\ncurl -sL ${ORIGIN}/api/v1/dataset | gunzip > priors.json`,
      },
    ],
    note: "Up to 3,000 requests per 10 minutes. Credit Priors and the benchmark's own publisher. The scores are theirs, and some limit reuse.",
    links: (
      <>
        <a href={`${ORIGIN}/api/v1`}>Open the API</a>
        <Link href="/webhooks">Webhooks</Link>
        <Link href="/cli#rest">Rank models over HTTP</Link>
      </>
    ),
  },
  {
    id: "export",
    name: "Export data",
    icon: IconDownload,
    text: (
      <>
        Every chart has an export button: PNG or SVG for the picture, CSV or JSON for the numbers behind it. For the
        data itself, today or any day since September 5, 2026, use the API. Any CLI command prints JSON with{" "}
        <code className="mono text-ink">--json</code>.
      </>
    ),
    blocks: [
      {
        label: "With the CLI",
        code: "priors bench terminal-bench-4 --json > terminal-bench-4.json\npriors rank --top 50 --json > ranking.json",
      },
    ],
    links: <a href="#api">The API</a>,
  },
];

const onHash = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};
/** One tool at a time. Every panel is in the page, and `/tools#import` opens on that one. */
export function ToolTabs({ tools }: { tools: number }) {
  const list = parts(tools),
    linked = useSyncExternalStore(
      onHash,
      () => location.hash.slice(1),
      () => "",
    );
  const [picked, setPicked] = useState<string | null>(null);
  const at = picked ?? (list.some((p) => p.id === linked) ? linked : "skill");
  useEffect(() => {
    const reset = () => setPicked(null);
    // A `<Link>` to `/tools#api` on this page (the footer's) changes the address without a hashchange event.
    const follow = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="/tools#"]');
      if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey) setPicked(link.hash.slice(1));
    };
    addEventListener("hashchange", reset);
    addEventListener("click", follow, true);
    return () => {
      removeEventListener("hashchange", reset);
      removeEventListener("click", follow, true);
    };
  }, []);
  const pick = (id: string) => {
    setPicked(id);
    history.replaceState(history.state, "", `#${id}`);
  };
  const key = (e: KeyboardEvent) => {
    const i = list.findIndex((p) => p.id === at),
      to =
        e.key === "ArrowRight"
          ? i + 1
          : e.key === "ArrowLeft"
            ? i - 1
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? list.length - 1
                : null;
    if (to === null) return;
    e.preventDefault();
    const id = list[(to + list.length) % list.length].id;
    pick(id);
    document.getElementById(`tab-${id}`)?.focus();
  };
  return (
    <div className="tools">
      <div role="tablist" aria-label="Tools" className="tools-tabs" onKeyDown={key}>
        {list.map((p) => (
          <button
            key={p.id}
            id={`tab-${p.id}`}
            type="button"
            role="tab"
            aria-selected={p.id === at}
            aria-controls={p.id}
            tabIndex={p.id === at ? 0 : -1}
            onClick={() => pick(p.id)}
          >
            <p.icon size={22} stroke={1.5} aria-hidden="true" />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      {list.map((p) => (
        <section
          key={p.id}
          id={p.id}
          role="tabpanel"
          aria-labelledby={`tab-${p.id}`}
          className="tools-panel"
          hidden={p.id !== at}
        >
          <h2 className="sr-only">{p.name}</h2>
          <p>{p.text}</p>
          {p.list && (
            <dl className="tools-api">
              {p.list.map(([path, what]) => (
                <div key={path}>
                  <dt>{path}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          )}
          {p.params && (
            <>
              <p>
                <code className="mono text-ink">/top</code> and <code className="mono text-ink">/places</code> take:
              </p>
              <dl className="tools-api">
                {p.params.map(([name, what]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {p.blocks && (
            <div className="tools-term">
              {p.blocks.map((b) => (
                <CopyBlock key={b.label} label={b.label} text={b.code} />
              ))}
            </div>
          )}
          {p.note && <p>{p.note}</p>}
          <p className="stg-links">{p.links}</p>
        </section>
      ))}
      <p className="stg-note" id="token">
        Reading is open to everyone. For the skill, the MCP server or the CLI to change your own page, mint an agent
        token on the page: Edit page, Agent access, Mint token. <Link href="/cli#token">How the token works</Link>
      </p>
    </div>
  );
}
