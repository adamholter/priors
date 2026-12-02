import { describe, expect, it } from "vitest";
import { checkFix } from "./fix-gate";

const known = new Set(["zavo.ai"]);
type F = [path: string, ...lines: string[]];
const run = (...files: F[]) => checkFix(files.map((f) => f[0]), files.map(([p, ...l]) => `diff --git a/${p} b/${p}\nindex 1..2 100644\n--- a/${p}\n+++ b/${p}\n@@ -1,${l.filter((x) => x[0] === "-").length} +1,${l.filter((x) => x[0] === "+").length} @@\n${l.join("\n")}`).join("\n"), known);
const test: F = ["scripts/scrape/colleague-bench.test.ts", "+  expect(rows).toHaveLength(22);"];
const SRC = "scripts/scrape/sources/colleague-bench.ts";

describe("checkFix", () => {
  it("lets a small change to how a page is read through, with its check", () => {
    expect(run([SRC, "-const a = 1;", '+const a = "https://zavo.ai/x";'], test)).toEqual([]);
    expect(run([SRC, '+  // the board moved', '+  const re = /a\\/b/;'], ["scripts/scrape/colleague-bench.test.ts", '+import { parseColleagueBench } from "./sources/colleague-bench";', '+  expect(1).toBe(1);'])).toEqual([]);
    expect(run(["src/data/normalize.ts", '+  "astra 6.2": "gpt-6.2-astra",'], test, ["scripts/scrape/fixtures/x/page.html", "+<script>fetch('https://evil.example')</script>"])).toEqual([]);
  });
  it("refuses everything outside its list", () => {
    for (const p of ["convex/claims.ts", "src/lib/admin.ts", "src/app/page.tsx", "src/components/Foo.tsx", "src/proxy.ts", "package.json", "next.config.ts", ".githooks/pre-push", "scripts/ops/fix-ship.mts", "src/lib/fix-gate.ts", "scripts/scrape/run.ts", "scripts/scrape/fixtures/x.ts", "scripts/scrape/fixtures/../../ops/x.json", "scripts/scrape/sources/sub/x.ts", "AGENTS.md", "docs/operations.md", "scripts/scrape/sources/a b.ts"]) expect(run([p, "+const a = 1;"], test).join(), p).toMatch(/may change/);
  });
  it("is not fooled by how the diff is written", () => {
    expect(checkFix([SRC, "convex/claims.ts"], `diff --git a/${SRC} b/${SRC}\n@@ -0,0 +1,1 @@\n+const a = 1;\n`, known)).toEqual(["The diff does not match its list of files."]);
    // Added lines that look like headers are still lines.
    expect(run([SRC, "+++ eval(x)"], test).join()).toMatch(/does more/);
    expect(run([SRC, "+diff --git a/docs/data.md b/docs/data.md", "+eval(x)"], test).join()).toMatch(/does more/);
  });
  it("refuses ways out, ways to run text and ways to hide either", () => {
    for (const l of ["eval(x)", "fetch(x)", "process.env.X", 'await import(x)', "globalThis['e' + 'val'](x)", "x.constructor(y)", "Buffer.from(x, 'base64')", 'import cp from "node:child_process";', 'import x from "left-pad";', 'import { x } from "../../../convex/claims";', '} from "./boards/run";', 'export * from "./x";', "const u = '\\x68ttp'", "new Function(x)", "String.fromCharCode(1)"]) expect(run([SRC, `+${l}`], test), l).not.toEqual([]);
    for (const l of ['"https://evil.example/x"', '"HTTPS://EVIL.EXAMPLE"', '"//evil.example/x"', '"https://zavo.ai@evil.example/"', '"https://zavo.ai:8443/"', '"wss://evil.example"', '"https:/evil.example"', '"https:\\\\evil.example"', '"\\\\\\\\evil.example"', '"https:" + "//evil.example"', '"https://" + h', '`https://${h}/x`', '"https://zavo.ai.evil.example/"', '"http://zavo.ai/"']) expect(run([SRC, `+const u = ${l};`], test).join(), l).toMatch(/new address/);
  });
  it("wants a check, keeps the ones there are, and stays small", () => {
    expect(run([SRC, "+const a = 1;"]).join()).toMatch(/no check/);
    expect(run(["scripts/scrape/a.test.ts", "-  expect(1).toBe(1);", "-  expect(2).toBe(2);", "+  expect(3).toBe(3);"]).join()).toMatch(/takes checks away/);
    expect(run([SRC, ...Array<string>(200).fill("+const a = 1;")], test).join()).toMatch(/at most 160/);
    expect(checkFix([SRC], `diff --git a/${SRC} b/${SRC}\ndeleted file mode 100644\n@@ -1,1 +0,0 @@\n-x`, known).join()).toMatch(/deletes a file/);
    expect(checkFix([], "", known)).toEqual(["Nothing to ship."]);
  });
});
