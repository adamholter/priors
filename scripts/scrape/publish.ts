/**
 * Publishing what the scrape built: the single-commit live branch the site reads, and the pointer that tells the site
 * which commit that is (docs/operations.md, "Live data without a build").
 *
 * The branch is kept in a bare repository of its own beside the source cache (<cache dir>/live.git), so a publish
 * writes the few files that changed as git objects and pushes only those: no checkout, no fresh repository, no
 * re-upload of the days and images that did not change.
 *
 * The pointer is an Edge Config item written with the Vercel CLI's login on this machine. The token is read from the
 * CLI's own file, refreshed with `vercel whoami` only when it is about to run out, and never printed.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PackedDelta } from "./core-history";
import { cacheDir } from "./source-cache";

const LIVE = () => process.env.PRIORS_LIVE_BRANCH ?? "data-live";
const REF = "refs/priors/live";
const repoDir = () => path.join(cacheDir(), "live.git");
/** Dated files older than this many days leave the branch (the daily archive on main keeps them). */
const KEEP_DAYS = 3;

type Env = Record<string, string | undefined>;
function git(
  args: string[],
  opts: { input?: string | Buffer; env?: Env; cwd?: string; timeout?: number } = {},
): string {
  // A caller's git environment (a hook's GIT_DIR, GIT_EXEC_PATH) must not reach this repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  return execFileSync("git", args, {
    encoding: "utf8",
    input: opts.input,
    cwd: opts.cwd,
    timeout: opts.timeout ?? 120_000,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...env, GIT_DIR: repoDir(), ...opts.env } as unknown as NodeJS.ProcessEnv,
  }).trim();
}
const tryGit = (args: string[], opts?: Parameters<typeof git>[1]) => {
  try {
    return git(args, opts);
  } catch {
    return undefined;
  }
};

/** The checkout's origin: where the live branch is pushed. PRIORS_LIVE_REMOTE overrides it (tests). */
function originUrl(): string {
  if (process.env.PRIORS_LIVE_REMOTE) return process.env.PRIORS_LIVE_REMOTE;
  return execFileSync("git", ["remote", "get-url", "origin"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

/** Makes the repository if it is not there and points it at the checkout's origin. */
export function ensureLiveRepo() {
  if (!existsSync(path.join(repoDir(), "HEAD"))) {
    mkdirSync(repoDir(), { recursive: true });
    git(["init", "-q", "--bare"]);
  }
  const url = originUrl();
  if (tryGit(["remote", "get-url", "origin"]) !== url) {
    tryGit(["remote", "remove", "origin"]);
    git(["remote", "add", "origin", url]);
  }
}

/** The live branch's commit as this machine last published or fetched it. */
export const liveSha = () => tryGit(["rev-parse", "-q", "--verify", REF]);
/** The live branch's commit on the remote now, without fetching anything (one small request). Undefined when it has none or cannot be asked. */
export function remoteLiveSha(): string | undefined {
  const out = tryGit(["ls-remote", "origin", `refs/heads/${LIVE()}`], { timeout: 30_000 });
  return out?.split(/\s/)[0] || undefined;
}
/** Brings the live branch here as the remote has it. Returns its commit, or undefined when the remote has none. */
export function fetchLive(): string | undefined {
  ensureLiveRepo();
  if (!tryGit(["fetch", "-q", "--depth", "1", "origin", `+refs/heads/${LIVE()}:${REF}`])) return undefined;
  return liveSha();
}

/** Writes the live branch's data files into the checkout (`data/snapshots`, `public/intro`): what the build starts from. */
export function materializeLive(workTree = process.cwd()) {
  if (!liveSha()) return;
  const files = git(["ls-tree", "-r", "--name-only", REF, "data/snapshots", "public/intro"])
    .split("\n")
    .filter(Boolean);
  if (files.length)
    git(["--work-tree", workTree, "checkout", REF, "--", ...files], {
      env: { GIT_INDEX_FILE: path.join(repoDir(), "materialize.index") },
    });
}

export interface PublishOut {
  sha: string;
  changed: boolean;
  files: string[];
  bytes: number;
  ms: number;
}

/**
 * Publishes the checkout's data files as the live branch: the latest files, today's dated files, the history archive
 * and the intro cards, over whatever the branch held, less dated files older than three days. Pushes only when the
 * tree differs from what is live. Throws when the push fails after three tries.
 */
export function publishLive(
  date: string,
  opts: {
    core?: {
      version: string;
      repaired?: boolean;
      bytes: Buffer;
      date: string;
      generatedAt: string;
      hash?: string;
      deltas?: PackedDelta[];
    };
    libraryBuiltAt?: number;
    workTree?: string;
    now?: number;
  } = {},
): PublishOut {
  const t0 = Date.now(),
    cwd = opts.workTree ?? process.cwd(),
    now = opts.now ?? Date.now();
  ensureLiveRepo();
  const prev = liveSha();
  const index = path.join(repoDir(), `publish.${process.pid}.index`),
    blobs = path.join(repoDir(), `publish.${process.pid}.blobs`),
    env = { GIT_INDEX_FILE: index };
  try {
    git(prev ? ["read-tree", prev] : ["read-tree", "--empty"], { env });
    const snap = path.join(cwd, "data/snapshots");
    if (!existsSync(path.join(snap, "latest.json.gz"))) throw new Error("no data/snapshots/latest.json.gz to publish");
    const add = [
      "latest.json.gz",
      "latest.library.json.gz",
      "history.bin.gz",
      `${date}.json.gz`,
      `${date}.library.json.gz`,
    ]
      .filter((f) => existsSync(path.join(snap, f)))
      .map((f) => `data/snapshots/${f}`);
    const intro = existsSync(path.join(cwd, "public/intro"))
      ? readdirSync(path.join(cwd, "public/intro"))
          .filter((f) => !f.startsWith("."))
          .map((f) => `public/intro/${f}`)
      : [];
    const paths = [...add, ...intro];
    const files = paths.map((p) => path.join(cwd, p));
    // Through files, not pipes: on macOS a write of a few hundred KB to a child's stdin now and then never arrives, and the publish waits out git()'s timeout.
    const made = opts.core
      ? [
          { p: "data/snapshots/latest.core-p2.json.gz", bytes: opts.core.bytes },
          ...(opts.core.deltas ?? []).map((d) => ({ p: `core-deltas/${d.from}.json.gz`, bytes: d.bytes })),
        ]
      : [];
    mkdirSync(blobs, { recursive: true });
    for (const [i, m] of made.entries()) {
      const file = path.join(blobs, String(i));
      writeFileSync(file, m.bytes);
      paths.push(m.p);
      files.push(file);
    }
    const shas = git(["hash-object", "-w", "--stdin-paths"], { input: files.join("\n") + "\n" }).split("\n");
    const info = paths.map((p, i) => `100644 ${shas[i]}\t${p}`);
    if (opts.core) {
      const meta = JSON.stringify({
        latest: shas[0],
        version: opts.core.version,
        repaired: opts.core.repaired,
        date: opts.core.date,
        generatedAt: opts.core.generatedAt,
        hash: opts.core.hash,
        ...(opts.core.deltas?.length && { deltas: opts.core.deltas.map((d) => d.from) }),
      });
      info.push(`100644 ${git(["hash-object", "-w", "--stdin"], { input: meta })}\tcore-p2-meta`);
    }
    // This branch is not the app: tell Vercel never to build it.
    info.push(
      `100644 ${git(["hash-object", "-w", "--stdin"], { input: '{ "ignoreCommand": "exit 0", "git": { "deploymentEnabled": false } }\n' })}\tvercel.json`,
    );
    if (opts.libraryBuiltAt)
      info.push(
        `100644 ${git(["hash-object", "-w", "--stdin"], { input: `${opts.libraryBuiltAt}\n` })}\tlibrary-built-at`,
      );
    // Out: dated files past the cutoff, differences to an older dataset, and intro cards the checkout no longer has.
    const cutoff = new Date(now - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    const had = git(["ls-files"], { env }).split("\n").filter(Boolean);
    const gone = had.filter((p) => {
      const d = p.match(/^data\/snapshots\/(\d{4}-\d{2}-\d{2})[.]/)?.[1];
      return (
        (d && d < cutoff) ||
        (p.startsWith("core-deltas/") && !paths.includes(p)) ||
        (p.startsWith("public/intro/") && intro.length > 0 && !intro.includes(p))
      );
    });
    git(["update-index", "--add", "--index-info"], {
      env,
      input: [...gone.map((p) => `0 0000000000000000000000000000000000000000\t${p}`), ...info].join("\n") + "\n",
    });
    const tree = git(["write-tree"], { env });
    if (prev && tree === git(["rev-parse", `${prev}^{tree}`]))
      return { sha: prev, changed: false, files: [], bytes: 0, ms: Date.now() - t0 };
    const who = {
      GIT_AUTHOR_NAME: tryGit(["config", "user.name"]) || "priors-scrape",
      GIT_AUTHOR_EMAIL: tryGit(["config", "user.email"]) || "scrape@mypriors.com",
    };
    const sha = git(["commit-tree", tree, "-m", `live data ${date} ${new Date(now).toISOString().slice(11, 16)}Z`], {
      env: { ...who, GIT_COMMITTER_NAME: who.GIT_AUTHOR_NAME, GIT_COMMITTER_EMAIL: who.GIT_AUTHOR_EMAIL },
    });
    // What this push uploads: the files whose content the branch did not already hold.
    const before = new Map(
      (prev ? git(["ls-tree", "-r", prev]) : "")
        .split("\n")
        .filter(Boolean)
        .map((l) => {
          const [meta, p] = l.split("\t");
          return [p, meta.split(" ")[2]] as const;
        }),
    );
    const fresh = paths.filter((p, i) => before.get(p) !== shas[i] && ![...before.values()].includes(shas[i]));
    const bytes = [...new Set(fresh.map((p) => shas[paths.indexOf(p)]))].reduce(
      (n, s) => n + Number(git(["cat-file", "-s", s])),
      0,
    );
    // GitHub sometimes drops a push mid-pack (HTTP 408, "remote end hung up"). Retry before calling it a failure.
    let pushed = false,
      last = "";
    for (let n = 1; n <= 3 && !pushed; n++) {
      const r = spawnSync("git", ["push", "-q", "--force", "origin", `${sha}:refs/heads/${LIVE()}`], {
        encoding: "utf8",
        timeout: 180_000,
        env: {
          ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))),
          GIT_DIR: repoDir(),
          GIT_TERMINAL_PROMPT: "0",
        } as unknown as NodeJS.ProcessEnv,
      });
      pushed = r.status === 0;
      if (!pushed) {
        last = (r.stderr || r.error?.message || "").trim().split("\n").pop() ?? "";
        console.error(`live push attempt ${n} failed: ${last}`);
        if (n < 3) spawnSync("sleep", [String(n * 10)]);
      }
    }
    if (!pushed) throw new Error(`the live branch could not be pushed: ${last}`);
    git(["update-ref", REF, sha]);
    tryGit(["prune", "--expire=now"]);
    return { sha, changed: true, files: fresh, bytes, ms: Date.now() - t0 };
  } finally {
    rmSync(blobs, { recursive: true, force: true });
    try {
      execFileSync("/bin/rm", ["-f", index, `${index}.lock`]);
    } catch {
      /* nothing to remove */
    }
  }
}

// ---- the site's pointer

export const TEAM = () => process.env.PRIORS_VERCEL_TEAM ?? "team_RQXowcVI5O6rxM5W3e98am65";
const PROJECT = () => process.env.PRIORS_VERCEL_PROJECT ?? "prj_UCq5JtrC4t4aluiaZenVj7n56Ema";
const EDGE_CONFIG = () => process.env.PRIORS_EDGE_CONFIG_ID ?? "ecfg_hlbegrdvcaofj38p3swfsojrvwpw";
const TAG = "priors-data";
const authFile = () =>
  process.env.PRIORS_VERCEL_AUTH ??
  (process.platform === "darwin"
    ? path.join(os.homedir(), "Library/Application Support/com.vercel.cli/auth.json")
    : path.join(os.homedir(), ".local/share/com.vercel.cli/auth.json"));

/** Seconds until the CLI's token runs out; Infinity when the file does not say. */
export function tokenSecondsLeft(): number {
  try {
    const a = JSON.parse(readFileSync(authFile(), "utf8")) as { expiresAt?: number };
    return a.expiresAt ? a.expiresAt - Date.now() / 1000 : Infinity;
  } catch {
    return 0;
  }
}
/** Any CLI call renews the token; this is the cheapest one. Takes a few seconds, so it runs only when the token is nearly out or was refused. */
export function refreshToken() {
  try {
    execFileSync("npx", ["--yes", "vercel", "whoami"], { stdio: "ignore", timeout: 60_000 });
  } catch {
    /* use what is on disk */
  }
}
function token(): string {
  if (tokenSecondsLeft() < 120) refreshToken();
  return (JSON.parse(readFileSync(authFile(), "utf8")) as { token: string }).token;
}

async function api(method: string, url: string, body?: unknown, retried = false): Promise<unknown> {
  const base = process.env.PRIORS_VERCEL_API ?? "https://api.vercel.com";
  const res = await fetch(`${base}${url}${url.includes("?") ? "&" : "?"}teamId=${TEAM()}`, {
    method,
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if ((res.status === 401 || res.status === 403) && !retried) {
    refreshToken();
    return api(method, url, body, true);
  }
  if (!res.ok) throw new Error(`${method} ${url.split("?")[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json().catch(() => ({}));
}

/** A value the site reads from its config (`configItem` in src/data/load.ts). Each write costs a cent, so write only what changed. */
export const writeConfigItem = (key: string, value: unknown) =>
  api("PATCH", `/v1/edge-config/${EDGE_CONFIG()}/items`, { items: [{ operation: "upsert", key, value }] });
export async function readConfigItem<T>(key: string): Promise<T | undefined> {
  return ((await api("GET", `/v1/edge-config/${EDGE_CONFIG()}/items`)) as { key: string; value: T }[]).find(
    (i) => i.key === key,
  )?.value;
}

/**
 * Points the site at a live commit, or confirms the commit it already has (`published` is when that commit went
 * live: a confirmation keeps it). The site trusts the pointer only while it was confirmed recently (POINTER_STALE_MS
 * in src/data/load.ts), so a job that stops confirming degrades to the site reading the branch, never to frozen data.
 */
export async function pointSite(sha: string, published: string = new Date().toISOString()): Promise<void> {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("need a 40-character commit sha");
  if (process.env.PRIORS_POINTER === "off") return; // tests and dry runs publish to a local branch only
  // Older publishers preserve unknown files. Only advertise a core built from this exact latest blob.
  const raw = tryGit(["show", sha + ":core-p2-meta"]);
  const meta = raw && JSON.parse(raw);
  const coreP2 =
    meta && meta.latest === tryGit(["rev-parse", sha + ":data/snapshots/latest.json.gz"])
      ? {
          version: meta.version,
          repaired: meta.repaired,
          date: meta.date,
          generatedAt: meta.generatedAt,
          hash: meta.hash,
          deltas: meta.deltas,
        }
      : undefined;
  await writeConfigItem("dataLive", { sha, published, coreP2, checked: new Date().toISOString() });
}
/** Drops the CDN's copies of every answer made from the live data (src/lib/data-cache-tag.ts). */
export async function purgeSite(): Promise<void> {
  if (process.env.PRIORS_POINTER === "off") return;
  await api("POST", `/v1/edge-cache/dangerously-delete-by-tags?projectIdOrName=${PROJECT()}`, {
    tags: [TAG],
    target: "production",
  });
}
