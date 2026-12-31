"use client";
import { IconChevronDown, IconPlug, IconSearch } from "@tabler/icons-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { LabLogo } from "@/components/LabLogo";
import { ORIGIN } from "./content";
import { Code } from "./parts";
import { topicPath } from "./topics";

export interface ToolInfo {
  name: string;
  description: string;
  args: string;
  write: boolean;
}

const TOKEN = "pri_your_token";
/** An `mcpServers` config, one field to a line. */
const config = (...fields: string[]) =>
  `{\n  "mcpServers": {\n    "priors": {\n${fields.map((f) => `      ${f}`).join(",\n")}\n    }\n  }\n}`;
/** Every snippet, with the reader's token or without it. */
const s = {
  claudeCode: (t: boolean) =>
    `claude mcp add --transport http priors ${ORIGIN}/mcp${t ? ` \\\n  --header "Authorization: Bearer ${TOKEN}"` : ""}`,
  remote: (t: boolean) =>
    config(`"url": "${ORIGIN}/mcp"`, ...(t ? [`"headers": { "Authorization": "Bearer ${TOKEN}" }`] : [])),
  stdio: (t: boolean) =>
    config(`"command": "priors"`, `"args": ["mcp"]`, ...(t ? [`"env": { "PRIORS_TOKEN": "${TOKEN}" }`] : [])),
  codex: (t: boolean) =>
    `[mcp_servers.priors]\ncommand = "priors"\nargs = ["mcp"]${t ? `\nenv = { PRIORS_TOKEN = "${TOKEN}" }` : ""}`,
  install: `curl -fsSL ${ORIGIN}/install.sh | sh`,
  npm: `npm install -g ${ORIGIN}/cli/priors-cli.tgz`,
  npx: `npx -y ${ORIGIN}/cli/priors-cli.tgz rank --top 10`,
  login: `priors login ${TOKEN}`,
};
const EXAMPLES: { cmd: string; note: string; write?: boolean }[] = [
  { cmd: "priors rank --top 10", note: "the default General frontier index" },
  { cmd: "priors rank --index @adamholter", note: "someone's published index, with their imported benchmarks" },
  { cmd: "priors rank --weights simplebench:3,arc-agi-3:1 --lab anthropic", note: "your own weights, one lab" },
  { cmd: 'priors model "opus 5.6"', note: "ranking plus every benchmark value" },
  { cmd: "priors bench terminal-bench-4 --limit 15", note: "a leaderboard as published" },
  { cmd: 'priors compare "opus 5.6" "gpt-6.3 astra"', note: "points per benchmark behind the gap" },
  { cmd: "priors history --mode adapting", note: "the ranking over time" },
  { cmd: "priors link --index @adamholter", note: "builder, share-card and chart links" },
  { cmd: `priors call fit_ranking order='["opus 5.6","gpt-6.3 astra","fable 5.2"]'`, note: "any tool, by name" },
  { cmd: s.login, note: "once, for your own page", write: true },
  { cmd: "priors whoami", note: "your page", write: true },
  { cmd: "priors index set coding.json", note: "add or change one index; the others stay", write: true },
  {
    cmd: `priors section set '{"id":"c","kind":"pareto","indexId":"coding"}' --at 1`,
    note: "add or change one section",
    write: true,
  },
  { cmd: 'priors theme --preset night --accent "#C2410C"', note: "your page's look", write: true },
  { cmd: "priors import mybench.json", note: "your own benchmark's results", write: true },
];

const Snippet = ({ label, text }: { label: string; text: string }) => <Code of={[{ name: label, code: text }]} />;

const CLIENTS: { id: string; name: string; mark: ReactNode; body: (t: boolean) => ReactNode }[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    mark: <LabLogo lab="anthropic" name="Claude Code" size={20} />,
    body: (t) => <Snippet label="Run in a terminal" text={s.claudeCode(t)} />,
  },
  {
    id: "codex",
    name: "Codex",
    mark: <LabLogo lab="openai" name="Codex" size={20} />,
    body: (t) => (
      <>
        <Snippet label="1. Install the CLI" text={s.install} />
        <Snippet label="2. Add to ~/.codex/config.toml" text={s.codex(t)} />
      </>
    ),
  },
  ...[
    ["cursor", "Cursor", "cursor"],
    ["claude-desktop", "Claude Desktop", "anthropic"],
    ["windsurf", "Windsurf", "windsurf"],
  ].map(([id, name, lab]) => ({
    id,
    name,
    mark: <LabLogo lab={lab} name={name} size={20} />,
    body: (t: boolean) => <Snippet label="Add to its MCP config" text={s.remote(t)} />,
  })),
  {
    id: "other",
    name: "Other",
    mark: <IconPlug size={20} stroke={1.6} aria-hidden="true" />,
    body: (t) => (
      <>
        <Snippet label="Takes a URL" text={s.remote(t)} />
        <Snippet label="Only starts local programs: install the CLI" text={s.install} />
        <Snippet label="Then add the local server" text={s.stdio(t)} />
      </>
    ),
  },
];

/** Pick your agent, get the one thing to paste. */
export function Connect() {
  const [id, setId] = useState("claude-code"),
    [token, setToken] = useState(false),
    now = CLIENTS.find((c) => c.id === id)!;
  return (
    <div className="dx-stack">
      <div className="dx-chips dx-clients" role="group" aria-label="Your agent">
        {CLIENTS.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === id} onClick={() => setId(c.id)}>
            {c.mark}
            {c.name}
          </button>
        ))}
      </div>
      {now.body(token)}
      <label className="cli-switch">
        <input type="checkbox" role="switch" checked={token} onChange={(e) => setToken(e.target.checked)} />
        <i aria-hidden="true" />
        Let it edit my page
      </label>
      {token && (
        <p>
          Put{" "}
          <Link className="underline" href={topicPath("token")}>
            your token
          </Link>{" "}
          in place of <code>{TOKEN}</code>.
        </p>
      )}
    </div>
  );
}

export const Terminal = () => (
  <>
    <Code
      of={[
        { name: "Install", code: s.install },
        { name: "npm", code: s.npm },
        { name: "Without installing", code: s.npx },
        { name: "Update", code: "priors update" },
      ]}
    />
    <p>
      <code>--json</code> on any command prints raw JSON. <code>priors tools</code> lists every tool, and{" "}
      <code>priors call &lt;tool&gt; key=value</code> runs any of them.
    </p>
    <h2>Commands</h2>
    <Commands write={false} />
    <h2>For your own page</h2>
    <p>
      These need{" "}
      <Link className="underline" href={topicPath("token")}>
        your token
      </Link>
      .
    </p>
    <Commands write />
  </>
);
const Commands = ({ write }: { write: boolean }) => (
  <ul className="cli-ex">
    {EXAMPLES.filter((e) => !!e.write === write).map((e) => (
      <li key={e.cmd}>
        <code>{e.cmd}</code>
        <span>{e.note}</span>
      </li>
    ))}
  </ul>
);

export const TokenFacts = () => (
  <>
    <p>
      Reading is open to everyone. Changing your page needs your token. On your page: Edit page, Agent access, Mint
      token. It starts with <code>pri_</code> and is shown once, and minting a new one replaces the old.
    </p>
    <p>
      Give it to the CLI with <code>priors login</code>, which saves it to <code>~/.config/priors/config.json</code>, or
      set <code>PRIORS_TOKEN</code>. Over HTTP, send it as <code>Authorization: Bearer</code>.
    </p>
    <p>
      No page yet?{" "}
      <Link href="/claim" className="underline">
        Claim a handle
      </Link>{" "}
      first. Signing in, uploading images and deleting a page stay in the browser.
    </p>
  </>
);
export const AllTools = ({ tools }: { tools: ToolInfo[] }) => (
  <div className="dx-tools">
    <Tools tools={tools} />
  </div>
);

interface Arg {
  name: string;
  required: boolean;
  type?: string;
  description?: string;
}
interface Schema {
  properties?: Record<string, { type?: string; description?: string; enum?: string[] }>;
}
let schemas: Promise<Map<string, Schema>> | undefined;
/** What each argument means, from the running server's catalog, read once when a tool is first opened. */
const loadSchemas = () =>
  (schemas ??= fetch("/api/tools")
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as { tools: { name: string; inputSchema: Schema }[] };
      return new Map(d.tools.map((t) => [t.name, t.inputSchema]));
    })
    .catch((e) => {
      schemas = undefined;
      throw e;
    }));
const argsOf = (t: ToolInfo, schema?: Schema): Arg[] =>
  t.args
    .split(", ")
    .filter(Boolean)
    .map((a) => {
      const name = a.replace(/\*$/, ""),
        p = schema?.properties?.[name];
      return {
        name,
        required: a.endsWith("*"),
        type: p?.enum ? p.enum.join(" | ") : p?.type,
        description: p?.description,
      };
    });
const firstSentence = (text: string) =>
  text
    .replace(/`/g, "")
    .match(/^.*?[.:](?=\s|$)/)?.[0]
    .replace(/:$/, ".") ?? text;
const KINDS = [
  ["all", "All"],
  ["read", "Read"],
  ["page", "Page"],
] as const;

/** Every tool on one line, found by typing; a row opens to its full description and arguments. */
function Tools({ tools }: { tools: ToolInfo[] }) {
  const [q, setQ] = useState(""),
    [kind, setKind] = useState<(typeof KINDS)[number][0]>("all"),
    [open, setOpen] = useState<string>(),
    [map, setMap] = useState<Map<string, Schema>>();
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return tools.filter(
      (t) =>
        (kind === "all" || (kind === "page") === t.write) &&
        words.every((w) =>
          `${t.name} ${t.name.replace(/_/g, " ")} ${t.description} ${t.args}`.toLowerCase().includes(w),
        ),
    );
  }, [tools, q, kind]);
  const toggle = (name: string) => {
    setOpen((o) => (o === name ? undefined : name));
    if (!map)
      loadSchemas().then(setMap, () => {
        /* the argument names still show */
      });
  };
  return (
    <div className="grid gap-3">
      <div className="cli-find">
        <label className="cli-search">
          <IconSearch size={16} aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a tool"
            aria-label="Find a tool"
          />
        </label>
        <div className="cli-seg" role="group" aria-label="Which tools">
          {KINDS.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
              {name}
            </button>
          ))}
        </div>
        <span className="cap" role="status">
          {shown.length} of {tools.length}
        </span>
      </div>
      <ul className="cli-tools">
        {shown.map((t) => {
          const on = open === t.name;
          return (
            <li key={t.name}>
              <button type="button" aria-expanded={on} onClick={() => toggle(t.name)}>
                <code>{t.name}</code>
                <span className="cli-tool-what" title={firstSentence(t.description)}>
                  {firstSentence(t.description)}
                </span>
                {t.write && <span className="cap">token</span>}
                <IconChevronDown size={15} aria-hidden="true" />
              </button>
              {on && (
                <div className="cli-tool-open">
                  <p>{t.description.replace(/`/g, "")}</p>
                  {t.args ? (
                    <dl>
                      {argsOf(t, map?.get(t.name)).map((a) => (
                        <div key={a.name}>
                          <dt>
                            <code>{a.name}</code>
                            {a.required && <small className="cap">required</small>}
                          </dt>
                          <dd>
                            {a.description ?? ""}
                            {a.type && <small className="cap"> {a.type}</small>}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="cap">No arguments</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!shown.length && (
        <p className="cli-prose">
          No tool matches.{" "}
          <button
            type="button"
            className="underline justify-self-start"
            onClick={() => {
              setQ("");
              setKind("all");
            }}
          >
            Clear
          </button>
        </p>
      )}
    </div>
  );
}
