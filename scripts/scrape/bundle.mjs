#!/usr/bin/env node
/**
 * Bundles the scheduled job (job.ts) into plain JavaScript: `node scripts/scrape/bundle.mjs <out dir>`.
 *
 * The job runs 96 times a day and most runs only ask a few dozen sites a question. Through tsx every run paid 0.4 s to
 * start and transformed whatever it imported; the bundle starts in a few hundredths and loads the scrapers, the build
 * and the publish step only on the runs that need them (each is a chunk of its own).
 *
 * Beside the bundle it writes code.json: for every source file a hash of all the code that file runs, and one for the
 * build. The job scrapes a source again when its hash changes and builds again when the build's does, so a push
 * re-reads exactly what it touched. `core` is the fingerprint of the data modules bundled here (core-version.ts).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { coreVersion } from "../core-version.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.resolve(process.argv[2] ?? path.join(root, ".scrape-bundle/dev"));
const sources = readdirSync(path.join(root, "scripts/scrape/sources"))
  .filter((f) => /\.ts$/.test(f) && !f.startsWith("_") && !f.endsWith(".test.ts"))
  .sort();
const entry = `
import { readFileSync } from "node:fs";
globalThis.__PRIORS_SOURCES__ = { ${sources.map((f) => `${JSON.stringify(f)}: () => import(${JSON.stringify(`./scripts/scrape/sources/${f}`)})`).join(", ")} };
try { globalThis.__PRIORS_CODE__ = JSON.parse(readFileSync(new URL("./code.json", import.meta.url), "utf8")); } catch { /* no hashes: nothing is scraped for a code change */ }
await import("./scripts/scrape/job.ts");
`;
mkdirSync(out, { recursive: true });
const result = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: "job-entry.ts", loader: "ts" },
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "node",
  target: "node22",
  packages: "external",
  outdir: out,
  entryNames: "job",
  chunkNames: "chunks/[name]-[hash]",
  outExtension: { ".js": ".mjs" },
  metafile: true,
  logLevel: "warning",
  absWorkingDir: root,
  tsconfig: path.join(root, "tsconfig.json"),
  // CommonJS globals some modules still reach for.
  banner: { js: `import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);` },
});

// Every file a module runs, by walking what it imports.
const inputs = result.metafile.inputs,
  hashOf = new Map();
const fileHash = (p) => {
  let h = hashOf.get(p);
  if (!h) {
    try {
      h = createHash("sha1")
        .update(readFileSync(path.join(root, p)))
        .digest("hex");
    } catch {
      h = "missing";
    }
    hashOf.set(p, h);
  }
  return h;
};
function closure(start) {
  const seen = new Set(),
    stack = [start];
  while (stack.length) {
    const p = stack.pop();
    if (seen.has(p) || !inputs[p]) continue;
    seen.add(p);
    for (const i of inputs[p].imports) if (!i.external) stack.push(i.path);
  }
  return createHash("sha1")
    .update(
      [...seen]
        .sort()
        .map((p) => `${p}:${fileHash(p)}`)
        .join("\n"),
    )
    .digest("hex")
    .slice(0, 16);
}
const code = {
  sources: Object.fromEntries(sources.map((f) => [f, closure(`scripts/scrape/sources/${f}`)])),
  build: closure("scripts/scrape/build.ts"),
  core: coreVersion(),
};
writeFileSync(path.join(out, "code.json"), JSON.stringify(code));
const size = (p) => Math.round(result.metafile.outputs[p].bytes / 1024);
const outs = Object.keys(result.metafile.outputs);
console.log(
  `bundled ${sources.length} sources into ${path.relative(root, out) || out}: job.mjs ${size(outs.find((p) => p.endsWith("job.mjs")))} KB, ${outs.length - 1} chunks`,
);
