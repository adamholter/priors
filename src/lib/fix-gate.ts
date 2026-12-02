/** What the daily bug fixer may ship by itself (scripts/ops/fix-ship.mts). Everything else is Adam's. */
const MAY = [/^scripts\/scrape\//, /^src\/data\//, /^src\/components\//, /^src\/engine\/fixtures\//, /^docs\//, /^src\/app\/(?:[^/]+\/)*[^/]+\.css$/, /^scripts\/verify\/interactions\.mjs$/];
const NEVER = [/auth/i, /admin/i, /Creator/, /creator-/, /benchmark-embed/, /^src\/components\/(?:HeaderAuth|AccountMenu|ResumeSignIn)/, /^docs\/(?:operations|pages-and-sharing)\.md$/, /^scripts\/scrape\/(?:run|harness|index)/];
const RISKY: [RegExp, string][] = [
  [/dangerouslySetInnerHTML|\beval\s*\(|new Function\b|\bchild_process\b|\bexecFile|\bspawn\s*\(|\bvm\b\s*\./, "runs code"],
  [/process\.env\b|localStorage\.(?:get|set)Item|document\.cookie|\bsecret\b|api[_-]?key|\btoken\b/i, "touches secrets or storage"],
  [/<script\b|<iframe\b|\bimport\s*\(\s*[^"'\s)]/i, "adds a script, frame or computed import"],
  [/\bfs\b|node:fs|writeFile|unlink|rmSync/, "touches files"],
];
const MAX_FILES = 10, MAX_LINES = 250;

/** Why a diff (`git diff -U0`) may not ship, or nothing. `known` is every host the code already names. */
export function checkFix(diff: string, known: Set<string>): string[] {
  const files = [...diff.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)].map((m) => m[2]), out: string[] = [];
  if (!files.length) return ["Nothing to ship."];
  if (files.length > MAX_FILES) out.push(`${files.length} files changed; at most ${MAX_FILES}.`);
  for (const f of files) if (!MAY.some((r) => r.test(f)) || NEVER.some((r) => r.test(f))) out.push(`${f} is not something a daily fix may change.`);
  if (/^(?:deleted file|new file mode 120000|new file mode 100755|old mode|Binary files)/m.test(diff)) out.push("Deletes a file, or adds a link, a program or a binary.");
  const code = diff.split(/^diff --git /m).slice(1).filter((d) => !/^a\/(?:docs\/|scripts\/scrape\/fixtures\/)/.test(d)).join("\n");
  const added = code.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")), removed = code.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
  if (added.length + removed.length > MAX_LINES) out.push(`${added.length + removed.length} lines changed; at most ${MAX_LINES}.`);
  if (removed.some((l) => /^-\s*(?:it|describe|expect|assert|await check)\b/.test(l)) && !added.some((l) => /^\+\s*(?:it|expect|assert|await check)\b/.test(l))) out.push("Takes tests away.");
  if (!added.some((l) => /^\+\s*(?:it|expect|assert)\b/.test(l))) out.push("Adds no test that would have caught it.");
  for (const l of added) {
    for (const [re, why] of RISKY) if (re.test(l)) out.push(`A line ${why}: ${l.slice(1, 90).trim()}`);
    for (const m of l.matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) if (!known.has(m[1].toLowerCase())) out.push(`Names a new address: ${m[1]}`);
  }
  return [...new Set(out)].slice(0, 12);
}
