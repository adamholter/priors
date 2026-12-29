/**
 * The scheduled run as launchd starts it (scripts/ops/daily-scrape.sh runs `job.mjs --scheduled`): everything around the
 * job that used to be shell, so an ordinary run starts one process and nothing else.
 *   - one run at a time (the lock scrape-now.sh also checks)
 *   - hands back to the shell (exit 75) for the two things only it does: updating the checkout when main moved, and the
 *     first run of a day (archive the finished day to main)
 *   - the log's "== <time> scrape" and "== done" lines (live-wait.mjs follows them)
 *   - announcements: a benchmark a publisher added, a label filed under another model, names no rule matched, a change
 *     in the set of failing sources. Each is a desktop notification, once.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { cacheDir } from "./source-cache";

/** Exit code that asks the shell wrapper for its slow path. */
export const NEEDS_SHELL = 75;
/** The shell's part of an ordinary run before this process starts (measured: bash, cd, two tests), counted in the run's time. */
const WRAPPER_MS = 25;
/** No run takes this long (the longest real one, a first run of the day that published, took 6.5 min): one that does is stuck. */
const STUCK_MS = 30 * 60_000;

const read = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
const pad = (n: number) => String(n).padStart(2, "0");
/** Local time as `date -Iseconds` prints it. */
export function isoLocal(d = new Date()): string {
  const off = -d.getTimezoneOffset(),
    sign = off < 0 ? "-" : "+";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

/** The text goes in as an argument, never into the AppleScript source: a message can quote a commit title. */
function notify(text: string) {
  if (process.env.PRIORS_NOTIFY === "off") return;
  spawnSync(
    "osascript",
    [
      "-e",
      "on run argv",
      "-e",
      'display notification (item 1 of argv) with title "Priors"',
      "-e",
      "end run",
      "--",
      text,
    ],
    { stdio: "ignore", timeout: 10_000 },
  );
}

/**
 * Which of a run's lines are news. The first run records what already exists for merged labels and unmatched names
 * without notifying (a baseline); after that each line it has not seen notifies once. Returns the notifications.
 */
export function announce(lines: string[], unknown: string[], file: string): string[] {
  const notes: string[] = [],
    seen = new Set(read(file).split("\n").filter(Boolean)),
    add: string[] = [];
  const fresh = (l: string) => !seen.has(l) && !add.includes(l);
  // Sources announce benchmarks the publisher added that Priors does not read yet.
  for (const l of [...new Set(lines.filter((x) => x.startsWith("NEW_BENCHMARK ")))].sort())
    if (fresh(l)) {
      add.push(l);
      notes.push(`New benchmark to add: ${l.slice("NEW_BENCHMARK ".length).replace(/"/g, "")}`);
    }
  for (const l of [...new Set(lines.filter((x) => x.startsWith("LOST_SERIES ")).map((x) => x.split(":")[0]))].sort())
    if (fresh(l)) {
      add.push(l);
      notes.push(
        `Priors: ${l.slice("LOST_SERIES ".length)} stopped returning its curves — the publisher changed its page`,
      );
    }
  // A label filed under a model it may not be: a new model hiding under an old one, so check normalize.ts.
  const merged = [...new Set(lines.filter((x) => x.startsWith("MERGED_LABELS ")))].sort();
  if (!seen.has("MERGED_LABELS_BASELINE")) {
    if (merged.length) add.push(...merged.filter(fresh), "MERGED_LABELS_BASELINE");
  } else
    for (const l of merged)
      if (fresh(l)) {
        add.push(l);
        notes.push(`Possible merged model: ${l.slice("MERGED_LABELS ".length).replace(/"/g, "")}`);
      }
  // Names no rule matched are dropped. New ones are announced together, once.
  const names = [...new Set(unknown)].sort();
  if (!seen.has("UNKNOWN_LABELS_BASELINE")) {
    if (names.length) add.push(...names.filter(fresh), "UNKNOWN_LABELS_BASELINE");
  } else {
    const news = names.filter(fresh);
    if (news.length) {
      add.push(...news);
      notes.push(
        `Priors: ${news.length} new unmatched model name${news.length === 1 ? "" : "s"}, dropped until normalize.ts knows them: ${news
          .slice(0, 3)
          .map((l) => l.replace(/^UNKNOWN_LABEL /, "").replace(/"/g, ""))
          .join(";")}`,
      );
    }
  }
  if (add.length) {
    try {
      mkdirSync(path.dirname(file), { recursive: true });
      appendFileSync(file, add.map((l) => l + "\n").join(""));
    } catch {
      /* announced again next time */
    }
  }
  return notes;
}

/** One notification per change in the set of failing sources, not one every run while a source stays broken. */
export function failingNote(failing: string[], date: string, file: string): string | undefined {
  const now = failing.map((id) => id + " ").join("");
  if (now === read(file).replace(/\n$/, "")) return undefined;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, now + "\n");
  } catch {
    /* compared again next run */
  }
  return now ? `Priors scrape ${date}: failing sources: ${now}— see logs/scrape.log` : undefined;
}

export async function scheduled(args: string[]): Promise<number> {
  const opt = (k: string) => {
    const i = args.indexOf(`--${k}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const cache = cacheDir(),
    now = new Date();
  const date = process.env.PRIORS_DATE ?? `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const only = (opt("only") ?? process.env.PRIORS_SCRAPE_ONLY)
    ?.split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const afterShell = args.includes("--after-shell");
  // One run at a time: a slow run must not overlap the next scheduled one. The shell holds the lock on its slow path.
  const lock = path.join(process.env.TMPDIR ?? "/tmp", "priors-scrape.lock"),
    pidFile = path.join(lock, "pid");
  if (!process.env.PRIORS_LOCK_HELD) {
    try {
      mkdirSync(lock);
    } catch {
      const pid = Number(read(pidFile));
      let alive = false;
      try {
        alive = pid > 0 && (process.kill(pid, 0), true);
      } catch {
        /* gone */
      }
      if (alive) {
        console.log(`Previous run (pid ${pid}) still going; skipping.`);
        return 0;
      }
      rmSync(lock, { recursive: true, force: true });
      try {
        mkdirSync(lock);
      } catch {
        return 1;
      }
    }
    writeFileSync(pidFile, String(process.pid));
    process.on("exit", () => {
      try {
        if (read(pidFile) === String(process.pid)) rmSync(lock, { recursive: true, force: true });
      } catch {
        /* left for the next run to clear */
      }
    });
  }
  // What only the shell does: update the checkout (main moved, or someone asked), and the first run of a day.
  if (!afterShell && (existsSync(path.join(cache, "sync-code")) || read(path.join(cache, "day")).trim() !== date)) {
    // The run's time is counted from here: the shell hands this back to the job it starts (PRIORS_RUN_T0).
    try {
      mkdirSync(cache, { recursive: true });
      writeFileSync(path.join(cache, "run-t0"), String(Math.round(performance.timeOrigin) - WRAPPER_MS));
    } catch {
      /* the job counts from its own start */
    }
    return NEEDS_SHELL;
  }

  console.log(`== ${isoLocal(now)} scrape ${date}${only?.length ? ` (${only.join(",")})` : ""}`);
  const lines: string[] = [],
    print = console.log;
  console.log = (...a: unknown[]) => {
    const l = a.join(" ");
    lines.push(l);
    print(l);
  };
  // launchd starts no run while one is going, so a stuck run stops the scrape until someone notices (2026-12-15: 8 hours).
  const stuck = setTimeout(() => {
    print(`The run failed: still going after ${STUCK_MS / 60_000} min, so it was stopped for the next run to start.`);
    notify(`Priors scrape for ${date} was stuck and was stopped — see logs/scrape.log`);
    process.exit(1);
  }, STUCK_MS);
  stuck.unref();
  const { runJob } = await import("./job");
  let exit = 1,
    quiet = "";
  try {
    const r = await runJob({
      date,
      only,
      full: args.includes("--full"),
      interactive: args.includes("--interactive") || !!only?.length,
      publish: !args.includes("--no-publish"),
      startedAt: Number(process.env.PRIORS_RUN_T0) || Math.round(performance.timeOrigin) - WRAPPER_MS,
      synced: process.env.PRIORS_SYNCED === "1",
      finish: (x) => {
        const notes = [
          ...x.notes,
          ...announce(
            lines,
            x.unknown,
            process.env.PRIORS_ANNOUNCED_FILE ?? path.join(os.homedir(), "priors/logs/announced-benchmarks.txt"),
          ),
        ];
        const f = failingNote(
          x.failing,
          date,
          process.env.PRIORS_FAILED_FILE ?? path.join(os.homedir(), "priors/logs/failing-sources.txt"),
        );
        if (f) notes.push(f);
        for (const n of notes) notify(n);
      },
    });
    exit = r.exit;
    if (r.ledger.did === "quiet") quiet = ` (nothing new, ${(r.ledger.wall / 1000).toFixed(2)}s)`;
  } catch (e) {
    print(`The run failed: ${e instanceof Error ? (e.stack ?? e.message) : e}`);
    notify(`Priors scrape failed for ${date} — see logs/scrape.log`);
  }
  clearTimeout(stuck);
  console.log = print;
  console.log(`== done ${isoLocal()}${quiet}`);
  return exit;
}
