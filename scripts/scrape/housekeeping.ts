/**
 * What the scheduled job looks after besides the sources, started with each sweep and run beside its requests so it
 * adds nothing to the run: whether main moved (the wrapper then updates the checkout), whether CI on main is red, new
 * visitor requests, the site's pointer, and the library and intro cards built on another machine. Each is on its own:
 * one that fails says so and the rest go on. Off with PRIORS_HOUSE=off (tests).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { cacheDir, type CacheState } from "./source-cache";

export interface Ran {
  code: number;
  out: string;
}
/** Runs a command without blocking the requests in flight. Never throws; a missing command is exit 127. */
export function sh(
  cmd: string,
  args: string[],
  opts: { env?: Record<string, string | undefined>; timeout?: number; input?: string } = {},
): Promise<Ran> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, {
      stdio: [opts.input === undefined ? "ignore" : "pipe", "pipe", "ignore"],
      env: { ...process.env, ...opts.env } as NodeJS.ProcessEnv,
      timeout: opts.timeout ?? 60_000,
    });
    let out = "";
    p.stdout!.on("data", (d: Buffer) => {
      out += d;
    });
    p.on("error", () => resolve({ code: 127, out }));
    p.on("close", (code) => resolve({ code: code ?? 1, out: out.trim() }));
    if (opts.input !== undefined) {
      p.stdin!.on("error", () => {});
      p.stdin!.end(opts.input);
    }
  });
}

/** The site trusts the pointer for POINTER_STALE_MS (src/data/load.ts, 13 hours) after it was last confirmed: confirm it well inside that. */
export const CONFIRM_MS = 6 * 3_600_000;

/** Main moved: leave a note for the wrapper, which updates the checkout before the next run (never under a running one). */
async function codeMoved() {
  if (!existsSync(".scrape-checkout")) return;
  const [remote, head] = await Promise.all([
    sh("git", ["ls-remote", "origin", "refs/heads/main"], { timeout: 20_000 }),
    sh("git", ["rev-parse", "HEAD"]),
  ]);
  const sha = remote.out.split(/\s/)[0];
  if (remote.code === 0 && /^[0-9a-f]{40}$/.test(sha) && sha !== head.out)
    writeFileSync(path.join(cacheDir(), "sync-code"), sha);
}

/** Red CI on main goes unseen otherwise: one alert per failing commit. */
async function redCi(notes: string[]) {
  const r = await sh(
    "gh",
    [
      "run",
      "list",
      "--repo",
      "adamholter/priors",
      "--branch",
      "main",
      "--event",
      "push",
      "--status",
      "completed",
      "--limit",
      "1",
      "--json",
      "conclusion,headSha,displayTitle",
      "--jq",
      '.[0] | select(.conclusion == "failure") | .headSha[0:8] + " " + .displayTitle[0:60]',
    ],
    { env: { PATH: `${os.homedir()}/.local/bin:${process.env.PATH ?? ""}` }, timeout: 20_000 },
  );
  if (r.code !== 0 || !r.out) return;
  const seen = path.join(process.env.TMPDIR ?? "/tmp", "priors-ci-alerted");
  let last = "";
  try {
    last = readFileSync(seen, "utf8").trim();
  } catch {
    /* first alert */
  }
  if (last === r.out) return;
  writeFileSync(seen, r.out + "\n");
  console.log(`CI failed on main: ${r.out}`);
  notes.push(`Priors CI failed on main: ${r.out}`);
}

/**
 * What visitors asked for on /request, pulled into a file outside the checkout. The token lives in the login keychain
 * (item priors-requests-token), never in the repo or the log. Without one nothing is pulled.
 */
async function requests(notes: string[]) {
  if (!existsSync("scripts/ops/pull-requests.mjs")) return;
  const token = await sh("security", ["find-generic-password", "-s", "priors-requests-token", "-w"], {
    timeout: 10_000,
  });
  if (token.code !== 0 || !token.out) return;
  let url = process.env.PRIORS_CONVEX_URL;
  if (!url) {
    try {
      url = readFileSync(".env.local", "utf8")
        .split("\n")
        .find((l) => l.startsWith("NEXT_PUBLIC_CONVEX_URL="))
        ?.slice("NEXT_PUBLIC_CONVEX_URL=".length)
        .trim()
        .replace(/^"|"$/g, "");
    } catch {
      /* the default below */
    }
  }
  const out = process.env.PRIORS_REQUESTS_FILE ?? path.join(os.homedir(), "priors/requests/requests.json");
  const r = await sh(process.execPath, ["scripts/ops/pull-requests.mjs", out], {
    env: { PRIORS_REQUESTS_TOKEN: token.out, PRIORS_CONVEX_URL: url || "https://small-eel-326.convex.cloud" },
    timeout: 30_000,
  });
  console.log(`requests: ${r.out.split("\n").pop() ?? ""}`);
  // "12 requests, 3 new since the previous file": say so once, when something new came in.
  const fresh = Number(r.out.match(/^\d+ requests?, (\d+) new since the previous file$/m)?.[1] ?? 0);
  if (r.code === 0 && fresh > 0)
    notes.push(`Priors: ${fresh} new request${fresh === 1 ? "" : "s"} in ~/priors/requests/requests.json`);
}

/** Points the site again if the last publish could not, confirms the pointer before the site stops trusting it, and renews the CLI's token before a publish would have to wait for that. */
async function pointer(state: CacheState, now: number) {
  const live = state.live;
  if (!live?.sha || process.env.PRIORS_POINTER === "off") return;
  const pub = await import("./publish");
  if (pub.tokenSecondsLeft() < 3 * 3600)
    await sh(
      existsSync("/usr/local/bin/vercel") ? "/usr/local/bin/vercel" : "npx",
      existsSync("/usr/local/bin/vercel") ? ["whoami"] : ["--yes", "vercel", "whoami"],
      { timeout: 60_000 },
    );
  if (live.pointed !== live.sha || now - (live.confirmedAt ?? 0) >= CONFIRM_MS) {
    await pub.pointSite(live.sha, live.published);
    console.log(`data pointer ${live.pointed === live.sha ? "confirmed" : "set"}: ${live.sha.slice(0, 8)}`);
    live.pointed = live.sha;
    live.confirmedAt = Date.now();
  }
}

/** Twice a day: the live branch on the remote is the one this machine published. If someone else pushed it, take theirs and say so. */
async function liveBranch(state: CacheState, notes: string[]) {
  const dir = path.join(cacheDir(), "live.git");
  if (!existsSync(dir)) return;
  const r = await sh("git", ["ls-remote", "origin", `refs/heads/${process.env.PRIORS_LIVE_BRANCH ?? "data-live"}`], {
    env: { GIT_DIR: dir },
    timeout: 20_000,
  });
  const sha = r.out.split(/\s/)[0];
  if (r.code !== 0 || !/^[0-9a-f]{40}$/.test(sha) || !state.live?.sha || sha === state.live.sha) return;
  const pub = await import("./publish");
  if (pub.fetchLive() !== sha) return;
  pub.materializeLive();
  console.log(
    `The live branch moved to ${sha.slice(0, 8)} from elsewhere (this machine had published ${state.live.sha.slice(0, 8)}); continuing from it.`,
  );
  notes.push("Priors: the live data branch was pushed from somewhere else; the scrape continues from that copy");
  state.live = { ...state.live, sha };
}

export async function housekeeping(
  state: CacheState,
  now: number,
  o: { slow: boolean; notes: string[]; only?: "pointer" },
): Promise<void> {
  if (process.env.PRIORS_HOUSE === "off") return;
  const guard = (name: string, p: Promise<unknown>) =>
    p.catch((e) => console.log(`${name}: ${e instanceof Error ? e.message : e}`));
  if (o.only === "pointer") {
    await guard("data pointer", pointer(state, now));
    return;
  }
  await Promise.all([
    guard("code check", codeMoved()),
    guard("CI check", redCi(o.notes)),
    guard("requests", requests(o.notes)),
    guard("data pointer", pointer(state, now)),
    o.slow ? guard("live branch check", liveBranch(state, o.notes)) : undefined,
    guard(
      "library and intro cards",
      import("./extras").then((x) => x.collectExtras(state, now, o.notes)),
    ),
  ]);
}
