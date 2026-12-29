/**
 * How the daily data fixer ships. Run from a clean checkout of main (~/priors-scrape), never from the one the fix was made in, so the rules that judge a
 * fix are not part of it:
 *   cd ~/priors-scrape && npx tsx scripts/ops/fix-ship.mts <worktree>
 * The worktree's fix is committed on top of origin/main. Refuses anything `src/lib/fix-gate.ts` does, then pushes the judged commit to main, where the
 * pre-push hook runs CI and the browser checks.
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { checkFix } from "../../src/lib/fix-gate";

const dir = realpathSync(process.argv[2] ?? "");
if (dir === realpathSync(process.cwd()))
  throw new Error("Run this from a clean checkout, with the fix's worktree as the argument.");
const git = (...a: string[]) =>
  execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
// The rules that judge are main's as it is now, and the same main is what the fix is compared with.
execFileSync("git", ["fetch", "-q", "origin", "main"]);
const main = execFileSync("git", ["rev-parse", "origin/main"], { encoding: "utf8" }).trim();
if (
  execFileSync("git", ["diff", "--name-only", main, "--", "scripts/ops", "src/lib/fix-gate.ts"], {
    encoding: "utf8",
  }).trim()
)
  throw new Error("This checkout is not main's: update it first.");
if (git("status", "--porcelain").trim()) throw new Error("Commit the fix first; nothing may be left uncommitted.");
git("rebase", "-q", main);
const head = git("rev-parse", "HEAD").trim(),
  range = [main, head];
const paths = git("diff", "--name-only", "-z", "--no-renames", ...range)
  .split("\0")
  .filter(Boolean);
const diff = git("diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "-U0", ...range);
// The hosts the scrapers read today, from the code itself: not from docs, tests or recorded pages, which a fix may write.
const known = new Set(
  git("grep", "-hoE", "https://[A-Za-z0-9.-]+", main, "--", "scripts/scrape/sources/*.ts", ":!*.test.ts")
    .split("\n")
    .map((h) => h.replace("https://", "").toLowerCase())
    .filter(Boolean),
);
const read = (path: string, side: "base" | "head") => {
  try {
    return execFileSync("git", ["-C", dir, "show", `${side === "base" ? main : head}:${path}`], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
};
const problems = checkFix(paths, diff, known, read);
if (problems.length) {
  console.error(`REFUSED. Leave this one for Adam.\n- ${problems.join("\n- ")}`);
  process.exit(2);
}
execFileSync("git", ["-C", dir, "push", "origin", `${head}:main`], { stdio: "inherit" });
console.log(`SHIPPED ${head}`);
