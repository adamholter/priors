/**
 * The mix library and the intro cards: slow to make (a minute or two on several cores) and wanted only when the
 * ranking they are made from moved, so another machine makes them (PRIORS_EXTRAS_HOST, default the fit workers' host
 * `adams-linux`; empty turns this off and `npm run library` remains).
 *
 *   after a publish   if the default lineup, the benchmarks or the models changed (or the top scores did and the last
 *                     request is half a day old), the remote is told to build for the commit just published. It reads
 *                     the code and the data from GitHub itself (scripts/ops/extras-remote.sh), so asking is one command.
 *   with each sweep   a finished build is copied here (<cache dir>/extras)
 *   before a publish  what was copied goes into the checkout, so it is published with the next data
 *
 * The site reads a library a few hours older than its snapshot without harm: fits are checked against the snapshot they
 * are used with (it was already up to two hours behind when this machine built it).
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Snapshot } from "../../src/data/types";
import { sh } from "./housekeeping";
import { cacheDir, type CacheState } from "./source-cache";

const HOST = () => process.env.PRIORS_EXTRAS_HOST ?? process.env.PRIORS_FIT_REMOTE ?? "adams-linux";
const SSH = ["-o", "ConnectTimeout=5", "-o", "BatchMode=yes"];
const HALF_DAY = 12 * 3_600_000;
const dir = () => path.join(cacheDir(), "extras");
const sha = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);

/** What the library and cards depend on: `structure` is the default lineup with the benchmark and model sets, `display` the top of the default ranking as a card prints it. */
export async function signature(snapshot: Snapshot): Promise<{ structure: string; display: string }> {
  const { computeIndex, defaultConfig, selectVariants } = await import("../../src/engine");
  const { defaultLineup } = await import("../../src/onboarding/defaults");
  const top = selectVariants(computeIndex(snapshot, defaultConfig(snapshot)).ranked, "best")
    .slice(0, 12)
    .map((r) => `${r.model.name}:${r.score.toFixed(1)}`);
  return {
    structure: sha(
      [
        defaultLineup(snapshot).join(","),
        snapshot.benchmarks
          .map((b) => b.id)
          .sort()
          .join(","),
        snapshot.models
          .map((m) => m.id)
          .sort()
          .join(","),
      ].join("|"),
    ),
    display: sha(top.join("|")),
  };
}

/** Puts a collected build into the checkout so the publish that follows carries it. Returns when the library in it was built (s), if anything was put. */
export function placeExtras(state: CacheState, date: string, workTree = process.cwd()): number | undefined {
  const x = state.extras;
  if (
    !x?.collectedAt ||
    (x.publishedAt ?? 0) >= x.collectedAt ||
    !existsSync(path.join(dir(), "latest.library.json.gz"))
  )
    return undefined;
  const snap = path.join(workTree, "data/snapshots"),
    intro = path.join(workTree, "public/intro");
  mkdirSync(snap, { recursive: true });
  mkdirSync(intro, { recursive: true });
  for (const name of ["latest.library.json.gz", `${date}.library.json.gz`])
    cpSync(path.join(dir(), "latest.library.json.gz"), path.join(snap, name));
  if (existsSync(path.join(dir(), "intro")))
    for (const f of readdirSync(path.join(dir(), "intro")))
      if (f.endsWith(".png")) cpSync(path.join(dir(), "intro", f), path.join(intro, f));
  x.publishedAt = Date.now();
  return Math.round(x.collectedAt / 1000);
}

/** After a publish: ask the remote for a new build when what it is made from changed. One ssh command; the remote fetches code and data itself. */
export async function requestExtras(
  snapshot: Snapshot,
  state: CacheState,
  live: string,
  date: string,
  say: (l: string) => void,
): Promise<void> {
  const host = HOST();
  if (!host || !existsSync("scripts/ops/extras-remote.sh")) return;
  const sig = await signature(snapshot),
    x = (state.extras ??= {});
  const wanted = `${sig.structure}.${sig.display}`,
    [haveStructure] = (x.wanted ?? x.signature ?? "").split(".");
  if (x.wanted === wanted || x.signature === wanted) return;
  const structural = haveStructure !== sig.structure;
  if (!structural && Date.now() - (x.requestedAt ?? 0) < HALF_DAY) return;
  const head = (await sh("git", ["rev-parse", "HEAD"])).out;
  let convex = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  if (!convex) {
    try {
      convex =
        readFileSync(".env.local", "utf8")
          .split("\n")
          .find((l) => l.startsWith("NEXT_PUBLIC_CONVEX_URL="))
          ?.slice("NEXT_PUBLIC_CONVEX_URL=".length)
          .trim()
          .replace(/^"|"$/g, "") ?? "";
    } catch {
      /* the library then fits only the default lineup */
    }
  }
  if (!/^[0-9a-f]{40}$/.test(head) || !/^[\w.-]+$/.test(wanted) || !/^[\w:/.-]*$/.test(convex)) return;
  const r = await sh(
    "ssh",
    [
      ...SSH,
      host,
      `cat > priors-extras.sh && (nohup bash priors-extras.sh ${head} ${live} ${wanted} ${date} '${convex}' > priors-extras.log 2>&1 &)`,
    ],
    { input: readFileSync("scripts/ops/extras-remote.sh", "utf8"), timeout: 20_000 },
  );
  if (r.code !== 0) {
    say(`library and intro cards: ${host} did not take the request (ssh exit ${r.code}); the last ones stay`);
    x.failedAt = Date.now();
    return;
  }
  x.wanted = wanted;
  x.requestedAt = Date.now();
  say(
    `library and intro cards: asked ${host} to build for ${live.slice(0, 8)} (${structural ? "the lineup, benchmarks or models changed" : "the top scores moved"})`,
  );
}

/** With each sweep: copy a finished build here. Says so once when a request has gone unanswered for two hours. */
export async function collectExtras(state: CacheState, now: number, notes: string[]): Promise<void> {
  const host = HOST(),
    x = state.extras;
  if (!host || !x?.wanted || !x.requestedAt || x.signature === x.wanted) return;
  const done = await sh(
    "ssh",
    [
      ...SSH,
      host,
      "cat priors-worker/out/done 2>/dev/null; grep -m1 -o DEFAULT_FIT_MISSING priors-extras.log 2>/dev/null",
    ],
    { timeout: 15_000 },
  );
  const [built, missing] = done.out.split("\n");
  if (done.code > 1 || built !== x.wanted) {
    if (now - x.requestedAt > 2 * 3_600_000 && (x.failedAt ?? 0) < x.requestedAt) {
      x.failedAt = now;
      notes.push(`Priors: ${host} has not built the mix library asked for two hours ago — see priors-extras.log there`);
    }
    return;
  }
  mkdirSync(dir(), { recursive: true });
  const copy = await sh(
    "rsync",
    ["-a", "--delete", "-e", `ssh ${SSH.join(" ")}`, `${host}:priors-worker/out/`, `${dir()}/`],
    { timeout: 60_000 },
  );
  if (copy.code !== 0) return;
  x.signature = x.wanted;
  x.collectedAt = now;
  console.log(`library and intro cards: collected from ${host}; they go out with the next publish`);
  if (missing)
    notes.push("Priors: the default lineup has no exact fit on today's data — see priors-extras.log on " + host);
}
