"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { IconDownload, IconFileUpload, IconPlugConnected, IconSparkles, IconTerminal2 } from "@tabler/icons-react";
import { CopyBlock } from "../cli/CopyBlock";

const ORIGIN = "https://mypriors.com";
interface Part {
  id: string;
  name: string;
  icon: typeof IconDownload;
  text: ReactNode;
  blocks?: { label: string; code: string }[];
  links: ReactNode;
}
const parts = (tools: number): Part[] => [
  {
    id: "skill",
    name: "Agent skill",
    icon: IconSparkles,
    text: "One file you give to Claude Code, Codex or any agent that reads skill files. It teaches the agent how to pull data out of Priors, how to add a benchmark to your page and how to edit the page when you ask. It is short, and fetches the detail for a task only when it needs it.",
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
        A hosted server at <code className="mono text-ink break-all">{ORIGIN}/mcp</code> with {tools} tools: rank models
        under any index, read a benchmark, compare, chart. Nothing to install. Reading is public, and the tools that
        change your page ask for your agent token.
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
    id: "export",
    name: "Export data",
    icon: IconDownload,
    text: (
      <>
        Every chart has an export button: PNG or SVG for the picture, CSV or JSON for the numbers behind it. The data
        itself is open as JSON: the catalog of benchmarks and models, and the whole dataset behind the charts (about 18
        MB) for today or any day since September 5, 2026. Any CLI command prints JSON with{" "}
        <code className="mono text-ink">--json</code>.
      </>
    ),
    blocks: [
      {
        label: "Over HTTP",
        code: `curl -s ${ORIGIN}/api/benchmarks        # every benchmark and model\ncurl -s --compressed ${ORIGIN}/api/snapshot -o snapshot.json\ncurl -s --compressed "${ORIGIN}/api/snapshot?date=2026-11-01"`,
      },
      {
        label: "With the CLI",
        code: "priors bench terminal-bench-4 --json > terminal-bench-4.json\npriors rank --top 50 --json > ranking.json",
      },
    ],
    links: <Link href="/cli#rest">The HTTP API</Link>,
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
    addEventListener("hashchange", reset);
    return () => removeEventListener("hashchange", reset);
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
          {p.blocks && (
            <div className="tools-term">
              {p.blocks.map((b) => (
                <CopyBlock key={b.label} label={b.label} text={b.code} />
              ))}
            </div>
          )}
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
