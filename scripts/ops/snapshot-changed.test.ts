import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../src/data/types";
import { snapshotChanged } from "./snapshot-changed";

const fixture = (): Snapshot => ({
  version: 1,
  date: "2026-10-04",
  generatedAt: "2026-10-04T00:00:00Z",
  labs: [{ id: "lab", name: "Lab", color: "blue" }],
  models: [
    { id: "model", name: "Model", labId: "lab", releaseDate: "2026-09-01", kind: "llm", reasoning: false, aliases: [] },
  ],
  variants: [{ id: "model@default", modelId: "model", effort: "default" }],
  benchmarks: [
    {
      id: "bench",
      name: "Bench",
      sourceId: "source",
      url: "https://example.com",
      description: "Benchmark",
      unit: "percent",
      higherIsBetter: true,
      category: "coding",
    },
  ],
  observations: [
    {
      benchmarkId: "bench",
      variantId: "model@default",
      value: 50,
      observedAt: "2026-10-04T00:00:00Z",
      sourceUrl: "https://example.com",
    },
  ],
  sources: [
    {
      sourceId: "source",
      status: "ok",
      fetchedAt: "2026-10-04T00:00:00Z",
      rowCount: 1,
      unknownLabels: [],
      rawPath: "data/raw/2026-10-04/source",
    },
  ],
  series: [],
});

describe("scheduled snapshot change gate", () => {
  it("ignores only refresh metadata, including a harmless day rollover", () => {
    const next = fixture();
    next.date = "2026-10-05";
    next.generatedAt = next.sources[0].fetchedAt = next.observations[0].observedAt = "2026-10-05T02:00:00Z";
    next.sources[0].rawPath = "data/raw/2026-10-05/source";
    expect(snapshotChanged(fixture(), next)).toBe(false);
  });
  it.each(["labs", "models", "variants", "benchmarks", "observations", "sources"] as const)(
    "detects %s additions and removals",
    (key) => {
      const removed = fixture();
      removed[key] = [];
      expect(snapshotChanged(fixture(), removed)).toBe(true);
      expect(snapshotChanged(removed, fixture())).toBe(true);
    },
  );
  it("preserves all score, model, benchmark and source data", () => {
    const changes: ((s: Snapshot) => void)[] = [
      (s) => {
        s.observations[0].value += 1;
      },
      (s) => {
        s.observations[0].details = { fetchedAt: "publisher-data" };
      },
      (s) => {
        s.models[0].releaseDate = "2026-09-02";
      },
      (s) => {
        s.benchmarks[0].lastUpdated = "2026-10-04";
      },
      (s) => {
        s.sources[0].status = "failed";
        s.sources[0].error = "outage";
      },
      (s) => {
        s.sources[0].unknownLabels.push("New Model");
      },
      (s) => {
        s.series.push({
          benchmarkId: "bench",
          variantId: "model@default",
          x: [1],
          y: [50],
          xLabel: "day",
          yLabel: "score",
          sourceUrl: "https://example.com",
        });
      },
      (s) => {
        s.estimates = [
          { benchmarkId: "bench", variantId: "model@default", value: 52, estimateKind: "scaled", evidence: ["paired"] },
        ];
      },
    ];
    for (const change of changes) {
      const next = fixture();
      change(next);
      expect(snapshotChanged(fixture(), next)).toBe(true);
    }
  });
  it("publishes a date rollover that changes default ranking eligibility", () => {
    const previous = fixture();
    previous.models[0].releaseDate = "2026-04-04";
    const next = structuredClone(previous);
    next.date = "2026-10-05";
    expect(snapshotChanged(previous, next)).toBe(true);
  });
  it("publishes a promotion's end, when nothing else changed", () => {
    const at = (generatedAt: string): Snapshot => ({
      ...fixture(),
      generatedAt,
      planResets: [
        {
          labId: "anthropic",
          plan: "Claude",
          source: "t",
          url: "",
          events: [],
          promos: [{ from: "2026-12-21T19:00:00Z", until: "2027-01-04T00:00:00Z", multiple: 2, url: "" }],
        },
      ],
    });
    expect(snapshotChanged(at("2027-01-03T23:30:00Z"), at("2027-01-03T23:45:00Z"))).toBe(false);
    expect(snapshotChanged(at("2027-01-03T23:45:00Z"), at("2027-01-04T00:00:00Z"))).toBe(true);
  });
  it("CLI compares to Git HEAD, detects first snapshots and fails on invalid input", () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "priors-gate-"));
    const file = path.join(cwd, "data/snapshots/latest.json.gz");
    const cli = path.resolve("scripts/ops/snapshot-changed.ts");
    const run = () =>
      spawnSync(process.execPath, ["--import", path.resolve("node_modules/tsx/dist/loader.mjs"), cli], {
        cwd,
        encoding: "utf8",
      }).status;
    try {
      execFileSync("git", ["init", "-q"], { cwd });
      execFileSync(
        "git",
        ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-qm", "init"],
        { cwd },
      );
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, gzipSync(JSON.stringify(fixture())));
      expect(run()).toBe(10);
      execFileSync("git", ["add", "."], { cwd });
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "snapshot"], {
        cwd,
      });
      const next = fixture();
      next.generatedAt = "2026-10-04T02:00:00Z";
      writeFileSync(file, gzipSync(JSON.stringify(next)));
      expect(run()).toBe(0);
      next.observations[0].value++;
      writeFileSync(file, gzipSync(JSON.stringify(next)));
      expect(run()).toBe(10);
      expect(run()).toBe(10); // Compare to HEAD, never the last local refresh.
      // Published snapshots can exceed execFileSync's default 1 MiB buffer.
      next.observations[0].details = { payload: randomBytes(1500000).toString("base64") };
      writeFileSync(file, gzipSync(JSON.stringify(next)));
      execFileSync("git", ["add", "."], { cwd });
      execFileSync(
        "git",
        ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "large snapshot"],
        { cwd },
      );
      expect(run()).toBe(0);
      writeFileSync(file, "invalid gzip");
      expect(run()).toBe(1);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
  it("CLI compares to the ref named by SNAPSHOT_BASELINE_REF when given", () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "priors-gate-ref-"));
    const file = path.join(cwd, "data/snapshots/latest.json.gz");
    const cli = path.resolve("scripts/ops/snapshot-changed.ts");
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
        cwd,
        encoding: "utf8",
      });
    const run = (ref?: string) =>
      spawnSync(process.execPath, ["--import", path.resolve("node_modules/tsx/dist/loader.mjs"), cli], {
        cwd,
        encoding: "utf8",
        env: { ...process.env, SNAPSHOT_BASELINE_REF: ref ?? "" },
      }).status;
    try {
      git("init", "-q", "-b", "main");
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, gzipSync(JSON.stringify(fixture())));
      git("add", ".");
      git("commit", "-qm", "main");
      const live = fixture();
      live.observations[0].value = 77;
      git("checkout", "-q", "-b", "live");
      writeFileSync(file, gzipSync(JSON.stringify(live)));
      git("commit", "-qam", "live");
      git("checkout", "-q", "main");
      writeFileSync(file, gzipSync(JSON.stringify(live)));
      expect(run()).toBe(10); // against main the new value is a change
      expect(run("live")).toBe(0); // against what is live it is not
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
  it("the scheduled shell starts the bundled job and nothing else; on its slow path it updates the marked checkout, bundles and runs it", () => {
    const root = mkdtempSync(path.join(tmpdir(), "priors-schedule-")),
      origin = path.join(root, "origin.git"),
      cwd = path.join(root, "checkout"),
      cache = path.join(root, "cache");
    const git = (dir: string, ...args: string[]) =>
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
        cwd: dir,
        encoding: "utf8",
      });
    try {
      mkdirSync(path.join(cwd, "scripts/ops"), { recursive: true });
      mkdirSync(path.join(cwd, "src"), { recursive: true });
      mkdirSync(path.join(cwd, "node_modules"), { recursive: true });
      writeFileSync(path.join(cwd, "scripts/ops/daily-scrape.sh"), readFileSync("scripts/ops/daily-scrape.sh"));
      writeFileSync(path.join(cwd, "src/x.ts"), "export {};\n");
      writeFileSync(path.join(cwd, "package-lock.json"), "{}\n");
      writeFileSync(path.join(cwd, ".gitignore"), "node_modules\n.scrape-bundle\n.scrape-checkout\n");
      git(cwd, "init", "-q", "-b", "main");
      git(cwd, "add", ".");
      git(cwd, "commit", "-qm", "initial");
      execFileSync("git", ["clone", "-q", "--bare", cwd, origin]);
      git(cwd, "remote", "add", "origin", origin);
      writeFileSync(
        path.join(cwd, "node_modules/.scrape-lock"),
        execFileSync("shasum", [path.join(cwd, "package-lock.json")], { encoding: "utf8" }).split(" ")[0] + "\n",
      );
      writeFileSync(path.join(cwd, "app-edit.txt"), "user edit");
      git(cwd, "add", "app-edit.txt");
      // Stub only what leaves the machine or is slow: node (the bundler and the job) and notifications. Git is real.
      const command = `
        node() {
          echo "node $*" >> "$NODE_LOG"
          case "$1" in
            scripts/scrape/bundle.mjs) mkdir -p "$2" && : > "$2/job.mjs" ;;
            *job.mjs) case " $* " in
              *" --after-shell "*) echo "job sees synced=\${PRIORS_SYNCED:-} t0=\${PRIORS_RUN_T0:-}" >> "$NODE_LOG"; return 0 ;;
              *) [ "$JOB_EXIT" != 75 ] || { mkdir -p "$PRIORS_SOURCE_CACHE" && echo 1700000000000 > "$PRIORS_SOURCE_CACHE/run-t0"; }; return "$JOB_EXIT" ;;
            esac ;;
          esac
        }
        osascript() { return 0; }
        export -f node osascript
        bash scripts/ops/daily-scrape.sh
      `;
      const log = path.join(root, "node.log");
      const run = (jobExit = "0", date = "2026-12-06") =>
        spawnSync("bash", ["-c", command], {
          cwd,
          encoding: "utf8",
          env: {
            ...process.env,
            NODE_LOG: log,
            JOB_EXIT: jobExit,
            PRIORS_SOURCE_CACHE: cache,
            TMPDIR: root,
            PRIORS_NOTIFY: "off",
            PRIORS_DATE: date,
          },
        });
      const calls = () => {
        const t = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
        rmSync(log, { force: true });
        return t;
      };
      const initial = git(cwd, "rev-parse", "HEAD");
      // Outside the marked scrape checkout the job refuses before touching anything.
      const refused = run();
      expect(refused.status).toBe(1);
      expect(refused.stdout).toContain("Not the scrape checkout");
      expect(git(cwd, "diff", "--cached", "--name-only")).toBe("app-edit.txt\n");
      expect(calls()).toEqual([]);
      // Marked, with no bundle yet: the slow path. It moves to origin/main (throwing the local edit away, as the marker allows),
      // bundles the job for this code and runs it, having noted the day.
      writeFileSync(path.join(cwd, ".scrape-checkout"), "");
      const first = run();
      expect(first.status, first.stderr + first.stdout).toBe(0);
      expect(git(cwd, "rev-parse", "HEAD")).toBe(initial);
      expect(git(cwd, "diff", "--cached", "--name-only")).toBe("");
      const made = calls();
      expect(made.shift()).toBe("node scripts/ops/index-now.mjs"); // the first run of a day tells search engines what changed
      expect(made[0]).toMatch(/^node scripts\/scrape\/bundle\.mjs \.scrape-bundle\/[0-9a-f]{16}$/);
      expect(made[1]).toBe("node .scrape-bundle/current/job.mjs --scheduled --after-shell");
      expect(made[2]).toBe("job sees synced= t0="); // the same commit as before: nothing was deployed
      expect(readFileSync(path.join(cache, "day"), "utf8").trim()).toBe("2026-12-06");
      expect(existsSync(path.join(root, "priors-scrape.lock"))).toBe(false);
      // An ordinary run: one process, no git, no shell work.
      const quick = run();
      expect(quick.status).toBe(0);
      expect(quick.stdout).toBe("");
      expect(calls()).toEqual(["node .scrape-bundle/current/job.mjs --scheduled"]);
      // The job hands back (exit 75) because main moved (it, a push or `scrape:now` left the marker): the shell updates the
      // checkout to the new commit, bundles it and runs the job again, telling it that this run deployed code and when it began.
      const other = path.join(root, "other");
      execFileSync("git", ["clone", "-q", origin, other]);
      writeFileSync(path.join(other, "src/x.ts"), "export const changed = 1;\n");
      git(other, "commit", "-qam", "code change");
      git(other, "push", "-q", "origin", "main");
      writeFileSync(path.join(cache, "sync-code"), "");
      const handed = run("75");
      expect(handed.status, handed.stderr + handed.stdout).toBe(0);
      expect(git(cwd, "rev-parse", "HEAD")).toBe(git(other, "rev-parse", "HEAD"));
      expect(existsSync(path.join(cache, "sync-code"))).toBe(false);
      const again = calls();
      expect(again[0]).toBe("node .scrape-bundle/current/job.mjs --scheduled");
      expect(again[1]).toMatch(/^node scripts\/scrape\/bundle\.mjs /); // the code changed, so a new bundle
      expect(again[2]).toBe("node .scrape-bundle/current/job.mjs --scheduled --after-shell");
      expect(again[3]).toBe("job sees synced=1 t0=1700000000000");
      // It hands back for a new day alone: no update of the checkout (main moving is not this run's business), the day is noted, the job runs.
      writeFileSync(path.join(other, "src/x.ts"), "export const changed = 2;\n");
      git(other, "commit", "-qam", "more code");
      git(other, "push", "-q", "origin", "main");
      const before = git(cwd, "rev-parse", "HEAD");
      const newDay = run("75", "2026-12-07");
      expect(newDay.status, newDay.stderr + newDay.stdout).toBe(0);
      expect(git(cwd, "rev-parse", "HEAD")).toBe(before);
      expect(calls()).toEqual([
        "node .scrape-bundle/current/job.mjs --scheduled",
        "node scripts/ops/index-now.mjs",
        "node .scrape-bundle/current/job.mjs --scheduled --after-shell",
        "job sees synced= t0=1700000000000",
      ]);
      expect(readFileSync(path.join(cache, "day"), "utf8").trim()).toBe("2026-12-07");
      expect(existsSync(path.join(cache, "run-t0"))).toBe(false);
      // A failing job's exit code is the script's. A job that died (a signal) is said so in the log: it could not say it itself.
      const failed = run("1");
      expect(failed.status).toBe(1);
      expect(failed.stdout).not.toContain("died");
      const crashed = run("134");
      expect(crashed.status).toBe(134);
      expect(crashed.stdout).toContain("The scrape process died (exit 134).");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
