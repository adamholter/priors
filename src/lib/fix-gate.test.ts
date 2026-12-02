import { describe, expect, it } from "vitest";
import { checkFix } from "./fix-gate";

const known = new Set(["zavo.ai"]);
const file = (path: string, ...lines: string[]) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n${lines.join("\n")}\n`;
const test = file("scripts/scrape/colleague-bench.test.ts", '+  expect(rows).toHaveLength(22);');

describe("checkFix", () => {
  it("lets a scraper fix with a test through", () => {
    expect(checkFix(file("scripts/scrape/sources/colleague-bench.ts", "-const a = 1;", '+const a = "https://zavo.ai/x";') + test, known)).toEqual([]);
    expect(checkFix(file("src/components/model/models.css", "+.a{color:var(--ink)}") + test, known)).toEqual([]);
  });
  it("refuses the backend, sign-in, admin, the build, itself and everything it was not given", () => {
    for (const p of ["convex/claims.ts", "src/lib/admin.ts", "src/app/admin/page.tsx", "src/app/api/search/route.ts", "src/proxy.ts", "package.json", "next.config.ts", ".githooks/pre-push", ".github/workflows/ci.yml", "scripts/ops/fix-ship.mts", "src/lib/fix-gate.ts", "src/components/auth/ClerkLayer.tsx", "src/components/HeaderAuth.tsx", "src/components/benchmark/CreatorBlocks.tsx", "public/skill/SKILL.md", "AGENTS.md", "vercel.json"]) expect(checkFix(file(p, "+const a = 1;") + test, known).join(), p).toMatch(/may change/);
  });
  it("refuses what a planted fix would need", () => {
    const bad = (line: string) => checkFix(file("src/components/Foo.tsx", `+${line}`) + test, known);
    for (const l of ['<a href="https://evil.example/x">', "<div dangerouslySetInnerHTML={{ __html: x }} />", "eval(x)", "fetch(process.env.X)", "document.cookie", "<iframe src={x} />", 'import(x)', "writeFileSync(a, b)"]) expect(bad(l), l).not.toEqual([]);
  });
  it("wants a test, keeps the ones there are, and stays small", () => {
    expect(checkFix(file("src/components/Foo.tsx", "+const a = 1;"), known).join()).toMatch(/no test/);
    expect(checkFix(file("scripts/scrape/a.test.ts", "-  expect(1).toBe(1);") + file("src/components/Foo.tsx", "+const a = 1;"), known).join()).toMatch(/tests away/);
    expect(checkFix(file("src/components/Foo.tsx", ...Array(300).fill("+const a = 1;")) + test, known).join()).toMatch(/at most 250/);
    expect(checkFix("diff --git a/src/components/A.tsx b/src/components/A.tsx\ndeleted file mode 100644\n" + test, known).join()).toMatch(/Deletes/);
    expect(checkFix("", known)).toEqual(["Nothing to ship."]);
  });
});
