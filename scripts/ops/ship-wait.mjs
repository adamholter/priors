#!/usr/bin/env node
/**
 * Last step of a push: wait for GitHub CI and the Vercel deploy of one commit, side by side, in one command.
 *   npm run ship:wait                                   HEAD
 *   npm run ship:wait -- <sha> [--path /models --text "words the page should now show"]
 * Prints a line when something changes. Stops at the first job that fails, with the lines that say why, and does not wait
 * for the rest. With --text it then waits for mypriors.com to show those words (as a browser sees the page).
 * Exit 0: all green (and shown). 1: something failed. 2: still going after 9 minutes, under the 10 an agent's command gets.
 */
import { execFile, execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    path: { type: "string", default: "/" },
    text: { type: "string" },
    repo: { type: "string", default: "adamholter/priors" },
    ci: { type: "boolean", default: false },
  },
});
const SITE = process.env.PRIORS_SITE ?? "https://mypriors.com";
/** The site gives anything that does not look like a browser a small link-preview page. */
const BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const start = Date.now(),
  deadline = start + 9 * 60_000;
const say = (s) => console.log(`${String(Math.round((Date.now() - start) / 1000)).padStart(3)}s  ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gh = (route, ...flags) =>
  new Promise((resolve) =>
    execFile("gh", ["api", `repos/${opt.repo}/${route}`, ...flags], { maxBuffer: 64e6, timeout: 30_000 }, (e, out) =>
      resolve(e ? undefined : out),
    ),
  );
const json = async (route) => {
  const out = await gh(route);
  try {
    return out && JSON.parse(out);
  } catch {
    return undefined;
  }
};

let sha = positionals[0] ?? "HEAD";
if (!/^[0-9a-f]{40}$/.test(sha)) {
  try {
    sha = execFileSync("git", ["rev-parse", `${sha}^{commit}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    const c = await json(`commits/${sha}`);
    if (!c) {
      console.error(`no commit ${sha}`);
      process.exit(1);
    }
    sha = c.sha;
  }
}
if (!(await json(`commits/${sha}`))) {
  console.error(
    `${sha.slice(0, 8)} is not on GitHub: the push did not land. Look for a pre-push failure above and push again.`,
  );
  process.exit(1);
}

const last = new Map();
const changed = (what, state) => {
  if (last.get(what) !== state) {
    last.set(what, state);
    say(`${what}: ${state}`);
  }
};

/** The end of a failed job's log, down to the lines that name the failure. */
async function why(job) {
  const route = `actions/jobs/${job.id}/logs`;
  // Newer versions of gh refuse to print a log's color codes without the flag, older ones do not know it.
  const log = (await gh(route, "--allow-escape-sequences")) ?? (await gh(route));
  if (!log) return `  see ${job.html_url}`;
  const lines = log.split("\n").map((l) => l.replace(/^\S+Z /, "").replace(/\x1b\[[0-9;]*m/g, ""));
  const bad = lines.filter((l) =>
    /\bFAIL(ED)?\b|AssertionError|^\S*Error:|##\[error\]|error TS\d+|✖|npm error code/.test(l),
  );
  return (
    [...new Set(bad.length ? bad : lines.slice(-20))]
      .slice(0, 20)
      .map((l) => `  ${l.slice(0, 240)}`)
      .join("\n") + `\n  ${job.html_url}`
  );
}

/** "done", "failed", or undefined while it runs. */
async function ci() {
  const runs = (await json(`actions/runs?head_sha=${sha}&per_page=20`))?.workflow_runs;
  if (!runs?.some((r) => r.name === "CI")) {
    changed("CI", "not started");
    return;
  }
  const jobs = (await Promise.all(runs.map((r) => json(`actions/runs/${r.id}/jobs?per_page=50`)))).flatMap(
    (j) => j?.jobs ?? [],
  );
  const failed = jobs.filter(
    (j) => j.status === "completed" && !["success", "skipped", "neutral", "cancelled"].includes(j.conclusion),
  );
  if (failed.length) {
    for (const j of failed) {
      changed(`CI ${j.name}`, "FAILED");
      console.log(await why(j));
    }
    return "failed";
  }
  if (runs.every((r) => r.status === "completed")) {
    if (runs.some((r) => r.conclusion !== "success")) {
      changed("CI", runs.map((r) => `${r.name} ${r.conclusion}`).join(", "));
      return "failed";
    }
    changed("CI", "green");
    return "done";
  }
  const left = jobs.filter((j) => j.status !== "completed").map((j) => j.name);
  changed("CI", left.length ? `waiting for ${left.join(", ")}` : "starting");
}

async function deploy() {
  const status = (await json(`commits/${sha}/status`))?.statuses?.find((s) => s.context === "Vercel");
  if (!status) {
    changed("Vercel", "not started");
    return;
  }
  changed("Vercel", status.description || status.state);
  if (status.state === "success") return "done";
  if (status.state !== "pending") return "failed";
}

async function until(check) {
  while (Date.now() < deadline) {
    const r = await check();
    if (r) return r;
    await sleep(5000);
  }
}
const shown = async () => {
  const res = await fetch(new URL(opt.path, SITE), {
    headers: { "user-agent": BROWSER },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => undefined);
  const ok = res?.ok && (await res.text()).includes(opt.text);
  changed(
    `${SITE}${opt.path}`,
    ok ? `shows "${opt.text}"` : `does not show "${opt.text}" yet (${res?.status ?? "no answer"})`,
  );
  return ok ? "done" : undefined;
};

say(`${opt.repo} ${sha.slice(0, 8)}`);
const quit = (code) => {
  say(code === 0 ? "all green" : code === 1 ? "FAILED" : "still going after 9 minutes: run it again");
  process.exit(code);
};
const all = await Promise.all([
  until(ci).then((r) => {
    if (r === "failed") quit(1);
    return r;
  }),
  opt.ci
    ? "done"
    : until(deploy).then(async (r) => {
        if (r === "failed") {
          await ci();
          quit(1);
        }
        return r && opt.text ? until(shown) : r;
      }),
]);
quit(all.every((r) => r === "done") ? 0 : 2);
