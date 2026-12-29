import { describe, expect, it } from "vitest";
import { checkFix } from "./fix-gate";

const known = new Set(["zavo.ai"]);
const SRC = "scripts/scrape/sources/colleague-bench.ts",
  TEST = "scripts/scrape/colleague-bench.test.ts";
const BASE =
  'import { text } from "./_board";\nconst PAGE = "https://zavo.ai/x";\nexport const a = (s: string) => text(s) + PAGE;\n';
type F = { path: string; add?: string[]; del?: string[]; base?: string | null; head?: string };
const t: F = {
  path: TEST,
  add: ["  expect(rows).toHaveLength(22);"],
  base: "it('x', () => {});\n",
  head: "it('x', () => {\n  expect(rows).toHaveLength(22);\n});\n",
};
/** A fix that adds `code` to a source file. */
const src = (code: string, over: Partial<F> = {}): F => ({
  path: SRC,
  add: code.split("\n"),
  base: BASE,
  head: `${BASE}${code}\n`,
  ...over,
});
function run(...files: F[]) {
  const diff = files
    .map(
      (f) =>
        `diff --git a/${f.path} b/${f.path}\nindex 1..2 100644\n--- a/${f.path}\n+++ b/${f.path}\n@@ -1,${f.del?.length ?? 0} +1,${f.add?.length ?? 0} @@\n${[...(f.del ?? []).map((l) => `-${l}`), ...(f.add ?? []).map((l) => `+${l}`)].join("\n")}`,
    )
    .join("\n");
  return checkFix(
    files.map((f) => f.path),
    diff,
    known,
    (p, side) => {
      const f = files.find((x) => x.path === p)!;
      return side === "base" ? (f.base === undefined ? "" : f.base) : (f.head ?? "");
    },
  );
}

describe("checkFix", () => {
  it("lets a small change to how a page is read through, with its check", () => {
    expect(
      run(
        src('export const b = "https://zavo.ai/y";\nexport const re = /https?:\\/\\/(\\w+)/;\n// moved: see the site'),
        t,
      ),
    ).toEqual([]);
    expect(run(src("export const c = `https://zavo.ai/${1}`;"), t)).toEqual([]);
    expect(
      run(
        {
          path: "src/data/normalize.ts",
          add: ['  "astra 6.2": "gpt-6.2-astra",'],
          base: "export const A = {};\n",
          head: 'export const A = { "astra 6.2": "gpt-6.2-astra" };\n',
        },
        t,
        { path: "scripts/scrape/fixtures/x/page.html", add: ["<script>fetch('https://evil.example')</script>"] },
      ),
    ).toEqual([]);
  });
  it("refuses everything outside its list, and a new file of code", () => {
    for (const p of [
      "convex/claims.ts",
      "src/lib/admin.ts",
      "src/app/page.tsx",
      "src/components/Foo.tsx",
      "package.json",
      ".githooks/pre-push",
      "scripts/ops/fix-ship.mts",
      "src/lib/fix-gate.ts",
      "scripts/scrape/run.ts",
      "scripts/scrape/fixtures/x.ts",
      "scripts/scrape/fixtures/../../ops/x.json",
      "scripts/scrape/sources/sub/x.ts",
      "AGENTS.md",
      "docs/operations.md",
      "scripts/scrape/sources/a b.ts",
    ])
      expect(run({ path: p, add: ["const a = 1;"] }, t).join(), p).toMatch(/may change/);
    expect(run(src("export const b = 1;", { base: null }), t).join()).toMatch(/new file of code/);
  });
  it("is not fooled by how the diff is written", () => {
    expect(
      checkFix(
        [SRC, "convex/claims.ts"],
        `diff --git a/${SRC} b/${SRC}\n@@ -0,0 +1,1 @@\n+const a = 1;\n`,
        known,
        () => "",
      ),
    ).toEqual(["The diff does not match its list of files."]);
    expect(run(src("++ eval(x)"), t).join()).toMatch(/eval/);
    expect(run(src("diff --git a/docs/data.md b/docs/data.md\neval(x)"), t).join()).toMatch(/eval|parse/);
  });
  it("refuses new ways out and ways to run text, however they are written", () => {
    for (const c of [
      "eval(x)",
      "fetch(x)",
      "globalThis['e' + 'val'](x)",
      "x['constructor'](y)",
      "process.env.X",
      "await import(x)",
      "import('x')",
      "import cp from 'node:child_process'",
      "import {\n  x\n}\nfrom\n'../../../convex/claims'",
      "export * from './x'",
      "import { withRunner } from './_board'",
      "new Function(x)",
      "Buffer.from(x)",
      "String.fromCharCode(1)",
      "\\u0065val(x)",
      "ctx.withPage(x)",
      "import fs = require('fs')",
    ])
      expect(run(src(c), t), c).not.toEqual([]);
  });
  it("refuses any address but a whole one the scrapers already read", () => {
    for (const u of [
      "'https://evil.example/x'",
      "'HTTPS://EVIL.EXAMPLE'",
      "'//evil.example'",
      "'https://zavo.ai@evil.example/'",
      "'https://zavo.ai:8443/'",
      "'wss://zavo.ai/'",
      "'http://zavo.ai/'",
      "'https:/evil.example'",
      "'https:\\\\\\\\evil.example'",
      "'\\\\x68ttps://evil.example/'".replace("\\\\x", "\\x"),
      "'https:' + x",
      "'https://' + x",
      "`https://${x}/`",
      "`${s}://${h}`",
      "'https://zavo.ai' + x",
      "['https://zavo.ai', x].join('')",
      "`https://zavo.ai${x}`",
      "'https://zavo.ai.evil.example/'",
      "'data:text/html,x'",
    ])
      expect(run(src(`export const u = ${u};`), t), u).not.toEqual([]);
  });
  it("counts uses, keeps away from scrapers that hold a key, and gives tests only what tests need", () => {
    const has = 'export const a = fetch("x");\n';
    expect(run({ path: SRC, add: ["fetch(y);"], base: has, head: `${has}fetch(y);\n` }, t).join()).toMatch(/fetch/);
    expect(
      run(
        {
          path: SRC,
          add: ["const b = 1;"],
          base: "const k = process.env.K;\n",
          head: "const k = process.env.K;\nconst b = 1;\n",
        },
        t,
      ).join(),
    ).toMatch(/with a key/);
    const spec = (line: string) => run({ ...t, add: [line, ...t.add!], head: `${line}\n${t.head}` });
    expect(spec('import { readFileSync } from "node:fs";')).toEqual([]);
    for (const l of [
      'import fs from "node:fs";',
      'import * as f from "node:fs";',
      'import { rmSync } from "node:fs";',
      'import { spawn } from "node:child_process";',
    ])
      expect(spec(l), l).not.toEqual([]);
  });
  it("wants a check, keeps the ones there are, and stays small", () => {
    expect(run(src("export const b = 1;")).join()).toMatch(/no check/);
    expect(
      run({
        path: "scripts/scrape/a.test.ts",
        del: ["  expect(1).toBe(1);", "  expect(2).toBe(2);"],
        add: ["  expect(3).toBe(3);"],
      }).join(),
    ).toMatch(/takes checks away/);
    expect(run(src(Array(200).fill("export {};").join("\n")), t).join()).toMatch(/at most 160/);
    expect(
      checkFix(
        [SRC],
        `diff --git a/${SRC} b/${SRC}\ndeleted file mode 100644\n@@ -1,1 +0,0 @@\n-x`,
        known,
        () => "",
      ).join(),
    ).toMatch(/deletes a file/);
    expect(checkFix([], "", known, () => "")).toEqual(["Nothing to ship."]);
  });
});
