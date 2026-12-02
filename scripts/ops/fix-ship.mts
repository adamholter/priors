/**
 * The only way the daily bug fixer ships. Run inside its worktree, with the fix committed on top of origin/main:
 *   npx tsx scripts/ops/fix-ship.mts
 * Looks at what would be pushed and refuses anything outside reading benchmarks and showing pages, anything large, and the things a planted fix
 * would need (new addresses, code that runs code, secrets). Then pushes to main, where the pre-push hook runs CI and the browser checks.
 */
import { execFileSync } from "node:child_process";
import { checkFix } from "../../src/lib/fix-gate";

const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
if (git("status", "--porcelain").trim()) throw new Error("Commit the fix first; nothing may be left uncommitted.");
git("fetch", "-q", "origin", "main");
git("rebase", "-q", "origin/main");
const diff = git("diff", "--no-color", "--no-ext-diff", "--no-renames", "-U0", "origin/main", "HEAD");
const known = new Set<string>();
for (const h of git("grep", "-hoE", "https?://[A-Za-z0-9.-]+", "origin/main", "--", "src", "scripts", "docs").split("\n")) known.add(h.replace(/^https?:\/\//, "").toLowerCase());
const problems = checkFix(diff, known);
if (problems.length) { console.error(`REFUSED. Leave this one for Adam.\n- ${problems.join("\n- ")}`); process.exit(2); }
execFileSync("git", ["push", "origin", "HEAD:main"], { stdio: "inherit" });
console.log(`SHIPPED ${git("rev-parse", "HEAD").trim()}`);
