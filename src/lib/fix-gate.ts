import ts from "typescript";

/**
 * What the daily data fixer may ship by itself (scripts/ops/fix-ship.mts). An allowlist: the readers of benchmark sites, what names things, their tests
 * and recorded pages. Everything else, and anything that looks like more than reading a page differently, is Adam's.
 */
const MAY = [
  /^scripts\/scrape\/sources\/[A-Za-z0-9._-]+\.ts$/,
  /^scripts\/scrape\/[A-Za-z0-9._-]+\.test\.ts$/,
  /^scripts\/scrape\/fixtures\/[A-Za-z0-9._/-]+\.(?:json|html|md|csv|txt)$/,
  /^src\/data\/(?:normalize(?:\.test)?|benchmark-facts|benchmark-size)\.ts$/,
  /^src\/data\/catalog\/[A-Za-z0-9._-]+\.ts$/,
  /^src\/engine\/fixtures\/expected\.json$/,
  /^docs\/data\.md$/,
];
const DATA = /\.(?:json|html|md|csv|txt)$/;
/** Names a change to how a page is read has no use for: ways out (network, files, processes) and ways to run text or build such names. */
const NO =
  /^(?:eval|Function|constructor|prototype|__proto__|globalThis|global|window|self|document|process|require|module|exports|child_process|worker_threads|exec(?:Sync|File|FileSync)?|spawn(?:Sync)?|fork|vm|fs|net|tls|dns|http2?|os|fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|navigator|localStorage|sessionStorage|cookie|Buffer|atob|btoa|fromCharCode|fromCodePoint|unescape|decodeURI(?:Component)?|Reflect|Proxy|setTimeout|setInterval|setImmediate|WebAssembly|env|withPage|evaluate|addScriptTag|goto|Deno|Bun)$/;
const TEST_IMPORT = /^import:(?:vitest|\.\/sources\/[a-z0-9-]+|\.\.\/\.\.\/src\/data\/normalize)#1$|^import:node:fs#1$/,
  TEST_NAMES =
    /^names:import \{ (?:readFileSync|describe|expect|it|normalizeLabel|[a-zA-Z0-9_, ]+) \} from "(?:node:fs|vitest|\.\/sources\/[a-z0-9-]+|\.\.\/\.\.\/src\/data\/normalize)";#1$/;

/** What a file can do, read from its parsed code: what it imports, the risky names it uses, and every address its strings could make. `why` is said when one is new. */
function abilities(code: string, known: Set<string>): Map<string, string> {
  const out = new Map<string, string>(),
    file = ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true);
  const times = new Map<string, number>();
  // Each use counts: a file that already does a thing once may not do it a second time.
  const add = (key: string, why: string) => {
    const n = (times.get(key) ?? 0) + 1;
    times.set(key, n);
    out.set(`${key}#${n}`, why);
  };
  if ((file as unknown as { parseDiagnostics?: unknown[] }).parseDiagnostics?.length) add("unparsed", "does not parse");
  // Scheme, authority or a backslash where one could be: judged on what the string means, not on how it is written.
  const address = (text: string) =>
    /\/\/|\\|[a-z][a-z0-9+.-]*:\s*$|^\s*(?:https?|wss?|ftp|data|file|blob|javascript|node|about|view-source):/i.test(
      text,
    );
  const whole = (text: string) => {
    const m = text.match(/^https:\/\/([A-Za-z0-9.-]+)(?:[/?#]|$)/);
    return m && known.has(m[1].toLowerCase()) && !/\/\/|\\/.test(text.slice(8)) ? m[0] : null;
  };
  const literal = (node: ts.Node, text: string, joined: boolean) => {
    if (NO.test(text)) add(`text:${text}`, `names ${text}`);
    if (!address(text)) return;
    const ok = whole(text);
    // A host that ends where more is joined on could become another host.
    if (!ok || (joined && !/[/?#]$/.test(ok)))
      add(`address:${text}`, `names a new address: ${text.replace(/[^\x20-\x7e]/g, "?").slice(0, 60)}`);
  };
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      if (n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
        const names = n.getText(file).replace(/\s+/g, " ");
        add(`import:${n.moduleSpecifier.text}`, `imports ${n.moduleSpecifier.text}`);
        if (n.moduleSpecifier.text !== "vitest") add(`names:${names}`, `imports more from ${n.moduleSpecifier.text}`);
        return;
      }
    }
    if (ts.isImportEqualsDeclaration(n) || n.kind === ts.SyntaxKind.ImportKeyword || ts.isMetaProperty(n))
      add(`dynamic:${n.parent?.getText(file).slice(0, 80)}`, "imports something worked out at run time");
    if (n.kind === ts.SyntaxKind.JsxElement || ts.isDecorator(n) || ts.isWithStatement(n))
      add(`odd:${n.kind}`, "uses something a scraper has no use for");
    if ((ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) && NO.test(n.text)) add(`name:${n.text}`, `uses ${n.text}`);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
      literal(
        n,
        n.text,
        !!n.parent &&
          ((ts.isBinaryExpression(n.parent) && n.parent.operatorToken.kind === ts.SyntaxKind.PlusToken) ||
            (ts.isArrayLiteralExpression(n.parent) && ts.isPropertyAccessExpression(n.parent.parent))),
      );
    if (ts.isTemplateExpression(n)) {
      literal(n, n.head.text, true);
      for (const s of n.templateSpans)
        if (/\/\/|\\|:\s*$/.test(s.literal.text)) add(`address:${s.literal.text}`, "builds an address from parts");
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return out;
}
const MAX_FILES = 8,
  MAX_LINES = 160,
  MAX_DATA_LINES = 4000;

/** Every file of a `git diff -U0` with its added and removed lines. Headers are read only before a file's first hunk, so a line of code cannot pass for one. */
function parse(diff: string) {
  const files: { head: string[]; added: string[]; removed: string[] }[] = [];
  let left = 0,
    right = 0;
  for (const l of diff.split("\n")) {
    if (left <= 0 && right <= 0) {
      if (l.startsWith("diff --git ")) {
        files.push({ head: [], added: [], removed: [] });
        continue;
      }
      const h = l.match(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
      if (h) {
        left = Number(h[1] ?? 1);
        right = Number(h[2] ?? 1);
        continue;
      }
      files.at(-1)?.head.push(l);
    } else if (l.startsWith("+")) {
      files.at(-1)!.added.push(l.slice(1));
      right--;
    } else if (l.startsWith("-")) {
      files.at(-1)!.removed.push(l.slice(1));
      left--;
    } else if (!l.startsWith("\\")) {
      left--;
      right--;
    }
  }
  return files;
}

/** Why a change may not ship, or nothing. `paths` is git's own list (`--name-only -z`), in the diff's order; `known` the hosts the scrapers already read; `read` a file as it was on main and as the fix leaves it. */
export function checkFix(
  paths: string[],
  diff: string,
  known: Set<string>,
  read: (path: string, side: "base" | "head") => string | null,
): string[] {
  const files = parse(diff),
    out: string[] = [];
  if (!paths.length) return ["Nothing to ship."];
  if (files.length !== paths.length) return ["The diff does not match its list of files."];
  if (paths.length > MAX_FILES) out.push(`${paths.length} files changed; at most ${MAX_FILES}.`);
  let lines = 0,
    dataLines = 0,
    tested = false;
  paths.forEach((path, i) => {
    const f = files[i],
      head = f.head.join("\n");
    if (!MAY.some((r) => r.test(path)) || path.includes("..")) {
      out.push(`${path.replace(/[^\x20-\x7e]/g, "?").slice(0, 120)} is not something a daily fix may change.`);
      return;
    }
    if (/^(?:deleted file|old mode|new mode|new file mode (?!100644)|Binary files|GIT binary)/m.test(head))
      out.push(`${path}: deletes a file, or changes what kind of file it is.`);
    if (DATA.test(path)) {
      dataLines += f.added.length + f.removed.length;
      return;
    }
    lines += f.added.length + f.removed.length;
    const test = /\.test\.ts$/.test(path);
    if (test && f.added.some((l) => /\bexpect\(/.test(l))) tested = true;
    if (
      test &&
      f.removed.filter((l) => /\bexpect\(/.test(l)).length > f.added.filter((l) => /\bexpect\(/.test(l)).length
    )
      out.push(`${path}: takes checks away.`);
    if (f.added.some((l) => /[^\x09\x20-\x7e\u2013\u2014\u2018\u2019\u201c\u201d\u00b7\u2026]/.test(l)))
      out.push(`${path}: has characters that cannot be read plainly.`);
    const now = read(path, "head");
    if (now == null) {
      out.push(`${path}: cannot be read.`);
      return;
    }
    // Only what the file could not do before counts. A new scraper is Adam's: there is nothing to compare it with.
    const before = read(path, "base");
    if (before == null && !test) {
      out.push(`${path}: is a new file of code.`);
      return;
    }
    // A scraper that signs in or holds a key is never touched without Adam.
    if (!test && /process\.env|keychain|find-generic-password|authorization/i.test(before ?? "")) {
      out.push(`${path}: reads something with a key.`);
      return;
    }
    const had = abilities(before ?? "", known);
    for (const [key, why] of abilities(now, known))
      if (
        !had.has(key) &&
        !(
          test &&
          (TEST_IMPORT.test(key) ||
            (TEST_NAMES.test(key) &&
              (!key.includes("node:fs") || key === 'names:import { readFileSync } from "node:fs";#1')) ||
            /^dynamic:import\.meta\.url#\d$/.test(key))
        )
      )
        out.push(`${path}: ${why}.`);
  });
  if (lines > MAX_LINES) out.push(`${lines} lines of code changed; at most ${MAX_LINES}.`);
  if (dataLines > MAX_DATA_LINES) out.push(`${dataLines} lines of recorded data changed; at most ${MAX_DATA_LINES}.`);
  if (!tested) out.push("Adds no check that would have caught it.");
  return [...new Set(out)].slice(0, 12);
}
