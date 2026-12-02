import { describe, expect, it } from "vitest";
import { autoApproves, claimCode, holdsCode, ownXAccounts, proofPlace, xLinks } from "../../convex/claimRules";

const ZAVO = "https://zavo.ai/colleague-bench", REPO = "https://github.com/adamholter/yesman-bench";

describe("claimCode", () => {
  it("names the account and differs every time", () => {
    expect(claimCode("ada", "01234567-89ab-cdef-0123-456789abcdef")).toBe("priors-verify-ada-0123456789ab");
    expect(claimCode("ada")).not.toBe(claimCode("ada"));
  });
});

describe("proofPlace", () => {
  it("takes the benchmark's own page, its front page and its well-known file", () => {
    for (const l of [ZAVO, `${ZAVO}/`, "https://zavo.ai/", "https://www.zavo.ai/colleague-bench", "https://zavo.ai/.well-known/priors.txt"]) expect(proofPlace(l, ZAVO)?.kind).toBe("site");
  });
  it("refuses every other page, so a comment or a page that repeats its address proves nothing", () => {
    for (const l of ["https://zavo.ai/blog/comments", "https://zavo.ai/?q=priors-verify-ada-1", "https://zavo.ai/#priors-verify-ada-1", "https://zavo.ai.evil.com/colleague-bench", "https://evil.com/colleague-bench", "https://sub.zavo.ai/", "http://zavo.ai/", "https://zavo.ai:8443/", "https://zavo.ai@evil.com/", "https://user:pw@zavo.ai/", "http://127.0.0.1/", "https://localhost/", "file:///etc/passwd", "javascript:alert(1)", "nope"]) expect(proofPlace(l, ZAVO)).toBeNull();
  });
  it("reads a repository's README at its default branch, and only the benchmark's own repository", () => {
    const want = { kind: "repo", fetch: "https://raw.githubusercontent.com/adamholter/yesman-bench/HEAD/README.md" };
    for (const l of [REPO, `${REPO}/blob/main/README.md`, "https://github.com/AdamHolter/Yesman-Bench"]) expect(proofPlace(l, REPO)).toMatchObject(want);
    // Issues and forks' commits are writable by strangers: whatever page of the repository is linked, only the README at HEAD is read.
    expect(proofPlace(`${REPO}/issues/1`, REPO)).toMatchObject(want);
    for (const l of ["https://github.com/evil/yesman-bench", "https://github.com/adamholter/other", "https://raw.githubusercontent.com/adamholter/yesman-bench/abc/README.md"]) expect(proofPlace(l, REPO)).toBeNull();
    expect(proofPlace(REPO, ZAVO)).toBeNull();
  });
  it("never trusts a site anyone can publish on", () => {
    expect(proofPlace("https://huggingface.co/spaces/a/b", "https://huggingface.co/spaces/a/b")).toBeNull();
    expect(proofPlace("https://docs.google.com/x", "https://docs.google.com/x")).toBeNull();
    expect(proofPlace("https://x.com/ada", "https://x.com/ada")).toBeNull();
  });
  it("takes an X post by its id alone", () => {
    expect(proofPlace("https://x.com/anyone/status/2127447590396428459?s=20", ZAVO)).toEqual({ kind: "x", id: "2127447590396428459", link: "https://x.com/i/status/2127447590396428459" });
    expect(proofPlace("https://x.com.evil.com/a/status/2127447590396428459", ZAVO)).toBeNull();
  });
});

describe("holdsCode", () => {
  const code = "priors-verify-ada-0123456789ab", page = proofPlace(ZAVO, ZAVO)!, file = proofPlace("https://zavo.ai/.well-known/priors.txt", ZAVO)!, repo = proofPlace(REPO, REPO)!;
  it("reads a page's verify tag in its head, and nothing visitors could write", () => {
    expect(holdsCode(`<head><meta name="priors-verify" content="${code}"></head>`, code, page)).toBe(true);
    expect(holdsCode(`<html><META content='${code}' name=priors-verify /><body>`, code, page)).toBe(true);
    for (const html of [`<head></head><body>${code}</body>`, `<head><title>${code}</title></head>`, `<head></head><body><meta name="priors-verify" content="${code}"></body>`, `<body><meta name="priors-verify" content="${code}">`, `<head><!-- <meta name="priors-verify" content="${code}"> --></head>`, `<head><script>'<meta name="priors-verify" content="${code}">'</script></head>`, `<head><meta name="description" content="${code}"></head>`, `<head><meta name="priors-verify" content="x ${code}"></head>`, `<head><title><meta name="priors-verify" content="${code}"></title></head>`]) expect(holdsCode(html, code, page)).toBe(false);
  });
  it("needs a whole line of the file", () => {
    expect(holdsCode(`hello\r\n${code}\n`, code, file)).toBe(true);
    expect(holdsCode(`not found: ${code}`, code, file)).toBe(false);
  });
  it("takes it anywhere in the README, which only the repository's writers can change", () => expect(holdsCode(`# Bench\n${code}`, code, repo)).toBe(true));
});

describe("ownXAccounts", () => {
  it("reads only what the page says about itself in its head", () => {
    expect(ownXAccounts('<head><meta name="twitter:site" content="@ZavoAI"><meta property="twitter:creator" content="canz101"><link rel="me" href="https://x.com/ilkangzr"></head><body><a href="https://x.com/tester">t</a><a rel="me" href="https://x.com/visitor">v</a><meta name="twitter:creator" content="@evil"></body>')).toEqual(["zavoai", "canz101", "ilkangzr"]);
  });
});

describe("xLinks", () => {
  it("finds the accounts a page links to, not share buttons", () => {
    expect(xLinks('<a href="https://x.com/canz101">a</a> <a href="https://twitter.com/IlkanGzr?lang=en">b</a> <a href="https://x.com/intent/post?text=https://x.com/evil">s</a>')).toEqual(["canz101", "ilkangzr", "evil"]);
    expect(xLinks('<a href="https://notx.com/fake">')).toEqual([]);
  });
});

describe("autoApproves", () => {
  const site = { kind: "site", codeFound: true } as const, x = { kind: "x", codeFound: true, author: "ada", owned: true } as const;
  it("needs the account, the code in the maker's own place, and the model's agreement", () => {
    expect(autoApproves(true, site, "maker")).toBe(true);
    expect(autoApproves(true, x, "maker")).toBe(true);
    expect(autoApproves(false, site, "maker")).toBe(false);
    expect(autoApproves(true, null, "maker")).toBe(false);
    expect(autoApproves(true, { ...site, codeFound: false }, "maker")).toBe(false);
    expect(autoApproves(true, { ...x, owned: false }, "maker")).toBe(false);
    for (const v of ["unsure", "not_maker"] as const) expect(autoApproves(true, site, v)).toBe(false);
  });
});
