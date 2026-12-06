import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const cli = path.resolve(__dirname, "../public/cli/priors.mjs");

describe("priors CLI", () => {
  it("ships a tarball that matches the file (run `node scripts/build-cli.mjs` after editing the CLI)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "priors-tgz-"));
    execFileSync("tar", ["-xzf", path.resolve(__dirname, "../public/cli/priors-cli.tgz"), "-C", dir]);
    expect(readFileSync(path.join(dir, "package/priors.mjs"), "utf8")).toBe(readFileSync(cli, "utf8"));
    const pkg = JSON.parse(readFileSync(path.join(dir, "package/package.json"), "utf8"));
    expect(pkg.bin.priors).toBe("./priors.mjs");
    expect(pkg.version).toBe(readFileSync(cli, "utf8").match(/const VERSION = "([^"]+)"/)![1]);
  });
});
