/**
 * What the daily data fixer may ship by itself (scripts/ops/fix-ship.mts). An allowlist: the readers of benchmark sites, what names things, their tests
 * and recorded pages. Everything else, and anything that looks like more than reading a page differently, is Adam's.
 */
const MAY = [/^scripts\/scrape\/sources\/[A-Za-z0-9._-]+\.ts$/, /^scripts\/scrape\/[A-Za-z0-9._-]+\.test\.ts$/, /^scripts\/scrape\/fixtures\/[A-Za-z0-9._/-]+\.(?:json|html|md|csv|txt)$/, /^src\/data\/(?:normalize(?:\.test)?|benchmark-facts|benchmark-size)\.ts$/, /^src\/data\/catalog\/[A-Za-z0-9._-]+\.ts$/, /^src\/engine\/fixtures\/expected\.json$/, /^docs\/data\.md$/];
const DATA = /\.(?:json|html|md|csv|txt)$/;
/** Words a change to how a page is read has no use for: ways out (network, files, processes), ways to run text, ways to build names of either. */
const NO = /\b(?:eval|Function|constructor|prototype|__proto__|globalThis|global|window|document|process|require|module|import\.meta|child_process|worker_threads|exec\w*|spawn\w*|fork|vm|fs|net|tls|dns|http2?|https\b(?!:)|os|XMLHttpRequest|WebSocket|EventSource|sendBeacon|navigator|localStorage|sessionStorage|cookie|Buffer|atob|btoa|fromCharCode|fromCodePoint|unescape|decodeURI\w*|Reflect|Proxy|setTimeout|setInterval|WebAssembly|secret|token|password|api[_-]?key)\b|\\x[0-9a-f]{2}|\\u|\bfetch\s*\(|\bimport\s*\(/i;
const MAX_FILES = 8, MAX_LINES = 160, MAX_DATA_LINES = 4000;

/** Every file of a `git diff -U0` with its added and removed lines. Headers are read only before a file's first hunk, so a line of code cannot pass for one. */
function parse(diff: string) {
  const files: { head: string[]; added: string[]; removed: string[] }[] = [];
  let left = 0, right = 0;
  for (const l of diff.split("\n")) {
    if (left <= 0 && right <= 0) {
      if (l.startsWith("diff --git ")) { files.push({ head: [], added: [], removed: [] }); continue; }
      const h = l.match(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
      if (h) { left = Number(h[1] ?? 1); right = Number(h[2] ?? 1); continue; }
      files.at(-1)?.head.push(l);
    } else if (l.startsWith("+")) { files.at(-1)!.added.push(l.slice(1)); right--; }
    else if (l.startsWith("-")) { files.at(-1)!.removed.push(l.slice(1)); left--; }
    else if (!l.startsWith("\\")) { left--; right--; }
  }
  return files;
}

/** Why a change may not ship, or nothing. `paths` is git's own list (`--name-only -z`), in the diff's order; `known` the hosts the scrapers already read. */
export function checkFix(paths: string[], diff: string, known: Set<string>): string[] {
  const files = parse(diff), out: string[] = [];
  if (!paths.length) return ["Nothing to ship."];
  if (files.length !== paths.length) return ["The diff does not match its list of files."];
  if (paths.length > MAX_FILES) out.push(`${paths.length} files changed; at most ${MAX_FILES}.`);
  let lines = 0, dataLines = 0, tested = false;
  paths.forEach((path, i) => {
    const f = files[i], head = f.head.join("\n");
    if (!MAY.some((r) => r.test(path)) || path.includes("..")) { out.push(`${path.replace(/[^\x20-\x7e]/g, "?").slice(0, 120)} is not something a daily fix may change.`); return; }
    if (/^(?:deleted file|old mode|new mode|new file mode (?!100644)|Binary files|GIT binary)/m.test(head)) out.push(`${path}: deletes a file, or changes what kind of file it is.`);
    if (DATA.test(path)) { dataLines += f.added.length + f.removed.length; return; }
    lines += f.added.length + f.removed.length;
    const test = /\.test\.ts$/.test(path);
    if (test && f.added.some((l) => /\bexpect\(/.test(l))) tested = true;
    if (test && f.removed.filter((l) => /\bexpect\(/.test(l)).length > f.added.filter((l) => /\bexpect\(/.test(l)).length) out.push(`${path}: takes checks away.`);
    for (const l of f.added) {
      if (NO.test(l)) out.push(`${path}: a line does more than read a page: ${l.trim().replace(/[^\x20-\x7e]/g, "?").slice(0, 80)}`);
      // No new way in: a change to how a page is read uses what the file already has. A test may add what tests use.
      if (/\bfrom\s*["'`]|^\s*(?:import|export\s*[*{])/.test(l) && !(test && /^import \{[A-Za-z0-9_, ]+\} from "(?:vitest|node:fs|\.\/sources\/[a-z0-9-]+)";$/.test(l))) out.push(`${path}: imports something new.`);
      if (/[^\x09\x20-\x7e\u2013\u2014\u2018\u2019\u201c\u201d\u00b7\u2026]/.test(l)) out.push(`${path}: has characters that cannot be read plainly.`);
      // Every address is written whole, https and a host the scrapers already read, and nothing else in the line may make one.
      const rest = l.replace(/https:\/\/([A-Za-z0-9.-]+)(?=["'`/\s)]|$)/g, (whole, h: string) => (known.has(h.toLowerCase()) ? "" : whole)).replace(/^\s*\/\/ .*$|^\s*\*? ?[^"'`]*$/, (c) => (/:\/|\/\//.test(c.replace(/^\s*\/\/ /, "")) ? c : ""));
      if (/[a-z]\s*:\s*[\\/]|[\\/]{2}|\b(?:https?|wss?|ftp|data|file|blob|javascript)\s*:/i.test(rest.replace(/^\s*\/\/ /, ""))) out.push(`${path}: names a new address: ${l.trim().replace(/[^\x20-\x7e]/g, "?").slice(0, 80)}`);
    }
  });
  if (lines > MAX_LINES) out.push(`${lines} lines of code changed; at most ${MAX_LINES}.`);
  if (dataLines > MAX_DATA_LINES) out.push(`${dataLines} lines of recorded data changed; at most ${MAX_DATA_LINES}.`);
  if (!tested) out.push("Adds no check that would have caught it.");
  return [...new Set(out)].slice(0, 12);
}
