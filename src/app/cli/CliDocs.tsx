"use client";
import { IconApi, IconChevronDown, IconPlug, IconSearch, IconTerminal2 } from "@tabler/icons-react";
import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LabLogo } from "@/components/LabLogo";
import "./cli.css";

export interface ToolInfo {
  name: string;
  description: string;
  args: string;
  write: boolean;
}

const ORIGIN = "https://mypriors.com",
  TOKEN = "pri_your_token";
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
  httpRank: `curl -s ${ORIGIN}/api/tools/rank_models -d '{"top":5,"index":{"weights":{"simplebench":1}}}'`,
  httpList: `curl -s ${ORIGIN}/api/tools`,
  httpWhoami: `curl -s ${ORIGIN}/api/tools/whoami -H "Authorization: Bearer $PRIORS_TOKEN" -d '{}'`,
};
const EXAMPLES: { cmd: string; note: string; write?: boolean }[] = [
  { cmd: "priors rank --top 10", note: "the default General frontier index" },
  { cmd: "priors rank --index @adamholter", note: "someone's published index, with their imported benchmarks" },
  { cmd: "priors rank --weights simplebench:3,arc-agi-3:1 --lab anthropic", note: "your own weights, one lab" },
  { cmd: 'priors model "opus 5.5"', note: "ranking plus every benchmark value" },
  { cmd: "priors bench terminal-bench-4 --limit 15", note: "a leaderboard as published" },
  { cmd: 'priors compare "opus 5.5" "gpt-6.1 sol"', note: "points per benchmark behind the gap" },
  { cmd: "priors history --mode adapting", note: "the ranking over time" },
  { cmd: "priors link --index @adamholter", note: "builder, share-card and chart links" },
  { cmd: `priors call fit_ranking order='["opus 5.5","gpt-6.1 sol","fable 5.1"]'`, note: "any tool, by name" },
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

const icon = { size: 20, stroke: 1.6, "aria-hidden": true } as const;
const CLIENTS: { id: string; name: string; mark: ReactNode; body: (t: boolean) => ReactNode }[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    mark: <LabLogo lab="anthropic" name="Claude Code" size={20} />,
    body: (t) => <Snippet big label="Run in a terminal" text={s.claudeCode(t)} />,
  },
  {
    id: "codex",
    name: "Codex",
    mark: <LabLogo lab="openai" name="Codex" size={20} />,
    body: (t) => (
      <>
        <Snippet label="1. Install the CLI" text={s.install} />
        <Snippet big label="2. Add to ~/.codex/config.toml" text={s.codex(t)} />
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
    body: (t: boolean) => <Snippet big label="Add to its MCP config" text={s.remote(t)} />,
  })),
  {
    id: "other",
    name: "Other MCP client",
    mark: <IconPlug {...icon} />,
    body: (t) => (
      <>
        <Snippet big label="Takes a URL" text={s.remote(t)} />
        <Snippet label="Only starts local programs: install the CLI" text={s.install} />
        <Snippet label="Then add the local server" text={s.stdio(t)} />
      </>
    ),
  },
  {
    id: "terminal",
    name: "Terminal",
    mark: <IconTerminal2 {...icon} />,
    body: (t) => (
      <>
        <Snippet big label="Install (puts priors in ~/.local/bin)" text={t ? `${s.install}\n${s.login}` : s.install} />
        <Snippet label="With npm" text={s.npm} />
        <Snippet label="Without installing" text={s.npx} />
        <Snippet label="Update later" text="priors update" />
        <div className="cli-prose">
          <p>
            One file, no dependencies, Node 18 or newer. Add <code>--json</code> to any command for raw JSON.{" "}
            <code>priors tools</code> lists every tool and <code>priors call &lt;tool&gt; key=value</code> runs any of
            them.
          </p>
        </div>
        <details className="cli-inner">
          <summary className="disclosure disclosure-inline">Commands</summary>
          <ul className="cli-ex">
            {EXAMPLES.map((e) => (
              <li key={e.cmd}>
                <code>{e.cmd}</code>
                <span>
                  {e.note}
                  {e.write ? " (needs your token)" : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </>
    ),
  },
  {
    id: "http",
    name: "HTTP",
    mark: <IconApi {...icon} />,
    body: (t) => (
      <>
        <Snippet big label={t ? "Your page" : "Run a tool"} text={t ? s.httpWhoami : s.httpRank} />
        <Snippet label="The catalog with JSON schemas" text={s.httpList} />
        <div className="cli-prose">
          <p>
            The MCP endpoint is <code>POST {ORIGIN}/mcp</code> (Streamable HTTP, stateless). Failures come back as{" "}
            <code>{`{ "error": "..." }`}</code> with the right status. The older <code>POST /api/agent</code> that the{" "}
            <Link href="/skill" className="underline">
              skill
            </Link>{" "}
            uses keeps working. To read benchmarks and scores as plain JSON, use the{" "}
            <Link href="/tools#api" className="underline">
              API
            </Link>
            .
          </p>
        </div>
      </>
    ),
  },
];
/** Links from elsewhere on the site name a section; these are the clients that now hold it. */
const ANCHOR: Record<string, string> = { mcp: "claude-code", cli: "terminal", rest: "http" };

/** Pick what you use, get the one snippet for it. */
export function CliDocs({ tools }: { tools: ToolInfo[] }) {
  const hash = useHash(),
    [picked, setPicked] = useState("claude-code"),
    [seen, setSeen] = useState(""),
    [token, setToken] = useState(false),
    list = useRef<HTMLDivElement>(null);
  if (seen !== hash) {
    setSeen(hash);
    const id = ANCHOR[hash] ?? hash;
    if (CLIENTS.some((c) => c.id === id)) setPicked(id);
  }
  const at = CLIENTS.findIndex((c) => c.id === picked),
    now = CLIENTS[at];
  const pick = (id: string) => {
    setPicked(id);
    setSeen(id);
    history.replaceState(history.state, "", `#${id}`);
  };
  const key = (e: React.KeyboardEvent) => {
    const to = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: CLIENTS.length - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = (to + CLIENTS.length) % CLIENTS.length;
    pick(CLIENTS[i].id);
    list.current?.querySelectorAll("button")[i]?.focus();
  };
  return (
    <div className="cli-page">
      <div>
        <Link href="/tools" transitionTypes={["nav-back"]} className="tools-back cap inline-block mb-3 hover:text-ink">
          ← Tools
        </Link>
        <h1 className="text-[36px] leading-tight">CLI and MCP</h1>
      </div>
      <section className="cli-pick" id="mcp">
        <span id="cli" />
        <span id="rest" />
        <div
          ref={list}
          role="tablist"
          aria-label="Your client"
          aria-orientation="vertical"
          className="cli-clients"
          onKeyDown={key}
        >
          {CLIENTS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              id={`cli-tab-${c.id}`}
              aria-selected={c.id === picked}
              aria-controls="cli-panel"
              tabIndex={c.id === picked ? 0 : -1}
              onClick={() => pick(c.id)}
            >
              {c.mark}
              {c.name}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="cli-panel" aria-labelledby={`cli-tab-${now.id}`} className="cli-panel">
          <div className="cli-panel-head">
            <h2>{now.name}</h2>
            <label className="cli-switch">
              <input type="checkbox" role="switch" checked={token} onChange={(e) => setToken(e.target.checked)} />
              <i aria-hidden="true" />
              With my token
            </label>
          </div>
          {now.body(token)}
          {token && <TokenFacts />}
        </div>
      </section>
      <section id="tools" className="grid gap-4">
        <h2 className="text-[26px]">Tools</h2>
        <Tools tools={tools} />
      </section>
      <div>
        <Fold id="token" title="Your agent token" hash={hash}>
          <TokenFacts />
        </Fold>
        <Fold
          id="index"
          title={
            <>
              The <code>index</code> argument
            </>
          }
          hash={hash}
        >
          <div className="cli-prose">
            <p>Most read tools rank under an index. Leave it out for the default. Otherwise pass any of:</p>
            <ul>
              <li>
                A published page: <code>@handle</code>, or <code>@handle/index-id</code> for one of its tabs. That
                page&apos;s own imported benchmarks come along.
              </li>
              <li>
                A mypriors.com link, or the <code>i=</code> value from one (<code>decode_index_link</code> turns it into
                an editable object).
              </li>
              <li>
                An object: <code>{`{ "weights": { "simplebench": 3, "arc-agi-3": 1 }, "strictness": 80 }`}</code>. Any
                IndexConfig field works, merged onto the default.
              </li>
            </ul>
          </div>
        </Fold>
        <Fold id="rules" title="What stays true" hash={hash}>
          <div className="cli-prose">
            <p>
              Scores come back as published. Nothing is stretched, estimated or invented; a score the index had to
              estimate is marked by how much of it is measured (<code>measuredShare</code>). A model is a model plus a
              reasoning effort. Cost is measured cost per task, never token price. Tools that only compute (
              <code>try_mix</code>, <code>solve_edit</code>, <code>fit_ranking</code>) never save; saving is always an
              explicit <code>upsert_index</code>.
            </p>
            <p>
              Not covered: the in-app assistant (it needs a browser sign-in), claiming a handle, image uploads, deleting
              a page, and removing an imported benchmark (re-importing the same id replaces it).
            </p>
          </div>
        </Fold>
      </div>
    </div>
  );
}

const TokenFacts = () => (
  <div className="cli-prose">
    <p>
      Reading is public. Tools that change your page need your token. On your page: Edit page, Agent access, Mint token.
      It looks like <code>pri_</code> and 48 characters, is shown once, and minting a new one replaces the old.
    </p>
    <p>
      Give it to the CLI with <code>priors login</code> (saved to <code>~/.config/priors/config.json</code>, readable
      only by you) or set <code>PRIORS_TOKEN</code>.
    </p>
    <p>
      No page yet?{" "}
      <Link href="/claim" className="underline">
        Claim a handle
      </Link>{" "}
      first; signing in, claiming a handle, uploading images and deleting a page stay in the browser.
    </p>
  </div>
);

function Snippet({ label, text, big }: { label: string; text: string; big?: boolean }) {
  const [state, setState] = useState<"" | "Copied" | "Not copied">("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("Copied");
    } catch {
      setState("Not copied");
    }
    setTimeout(() => setState(""), 1600);
  };
  return (
    <div className="cli-snip" data-big={big || undefined}>
      <span className="cli-snip-label">{label}</span>
      <div className="cli-snip-box">
        <pre>{text}</pre>
        <button type="button" className="btn cli-copy" onClick={copy} aria-label={`Copy ${label}`}>
          <span aria-live="polite">{state || "Copy"}</span>
        </button>
      </div>
    </div>
  );
}

/** A closed section that opens on its own when the address names it. */
function Fold({ id, title, children, hash }: { id: string; title: ReactNode; children: ReactNode; hash: string }) {
  const [open, setOpen] = useState(false),
    [seen, setSeen] = useState("");
  if (seen !== hash) {
    setSeen(hash);
    if (hash === id) setOpen(true);
  }
  return (
    <details id={id} className="cli-fold" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="disclosure">
        <h2>{title}</h2>
      </summary>
      {children}
    </details>
  );
}

const readHash = () => {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
};
const onHash = (f: () => void) => {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
};
const useHash = () => useSyncExternalStore(onHash, readHash, () => "");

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
