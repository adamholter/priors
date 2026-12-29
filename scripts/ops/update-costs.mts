/**
 * Keeps what /support says Priors costs in step with the bills (src/app/support/costs.ts; docs/operations.md, "The support page's costs").
 *   npx tsx scripts/ops/update-costs.mts [--dry]                                  hosting, from the last paid Vercel invoice; the scrape job runs this daily
 *   npx tsx scripts/ops/update-costs.mts --database=5.44 --signin=25 --analytics=0   the bills a script cannot read, from their receipts
 * Writes only what changed. When Vercel cannot be read, hosting keeps its last figure and the run exits 1 so the caller can say so.
 * Uses the Vercel login on this machine. Prints amounts, never a token.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { type Bills, costsOf, LAST_KNOWN, validBills } from "../../src/app/support/costs";
import { readConfigItem, TEAM, writeConfigItem } from "../scrape/publish";

const run = promisify(execFile),
  KEY = "supportCosts",
  DAY = 86_400_000;
/** Pinned: these commands are new, and what they print may change. */
const billing = async <T,>(...args: string[]) =>
  JSON.parse(
    (
      await run("npx", ["--yes", "vercel@69.7.0", "billing", ...args, "--json", "--scope", TEAM()], {
        timeout: 60_000,
        maxBuffer: 64 * 1024 * 1024,
      })
    ).stdout,
  ) as T;

/** Priors' part of the last invoice for a whole month, split the way the usage splits: the team's other projects share the invoice. */
async function hosting(): Promise<number> {
  const { invoices } = await billing<{ invoices: { id: string; status: string; total: string }[] }>("invoices", "list");
  for (const inv of invoices.filter((i) => i.status === "paid").slice(0, 8)) {
    // newest first; the ones in between are domains
    const { invoice } = await billing<{
      invoice: { lineItems: { billableItem?: string; periodStart?: string; periodEnd?: string }[] };
    }>("invoices", "inspect", inv.id);
    const month = invoice.lineItems.find((l) => l.billableItem === "edgeRequest");
    if (!month?.periodStart || !month.periodEnd) continue;
    const last = new Date(Date.parse(month.periodEnd) - DAY).toISOString().slice(0, 10); // --until takes in its whole day
    const usage = await billing<{
      groupBy: { data: { name: string; services: { product: string; cost: number; category: string }[] }[] };
    }>("usage", "--since", month.periodStart.slice(0, 10), "--until", last, "--group-by", "project");
    let ours = 0,
      all = 0;
    for (const p of usage.groupBy.data)
      for (const s of p.services) {
        if (s.category !== "usage") continue;
        all += s.cost;
        // The site's config belongs to the team, so Vercel files it under no project. Only Priors uses it.
        if (p.name === "priors" || s.product.startsWith("edgeConfig")) ours += s.cost;
      }
    if (!(ours > 0)) throw new Error("no usage for Priors in the invoice's month");
    return Math.round(((Number(inv.total) * ours) / all) * 100) / 100;
  }
  throw new Error("no paid invoice for a month");
}

const was = await readConfigItem<Bills>(KEY),
  next = { ...LAST_KNOWN, ...was };
let failed = false;
const say = (why: string) => {
  failed = true;
  console.error(`costs: ${why}`);
};
for (const a of process.argv.slice(2)) {
  const [, key, usd] = a.match(/^--(signin|database|analytics)=(\d+(?:\.\d+)?)$/) ?? [];
  if (key) next[key as keyof Bills] = Number(usd);
  else if (a !== "--dry") throw new Error(`unknown argument ${a}`);
}
try {
  next.hosting = await hosting();
} catch (e) {
  say(`the Vercel bill could not be read: ${(e as Error).message.split("\n")[0].slice(0, 200)}`);
}

const keys = Object.keys(LAST_KNOWN) as (keyof Bills)[],
  same = validBills(was) && keys.every((k) => was[k] === next[k]),
  { bill } = costsOf(next);
if (!validBills(next)) throw new Error("not a set of amounts");
if (!same && !process.argv.includes("--dry")) await writeConfigItem(KEY, next);
console.log(`costs: $${bill} a month (${keys.map((k) => `${k} $${next[k]}`).join(", ")})${same ? ", unchanged" : ""}`);

// The page also says supporters cover the bill. What they give is private, so it is kept outside this public repo; speak up when the bill passes it.
const pledged = path.join(os.homedir(), ".config/priors/support-monthly");
if (existsSync(pledged) && bill > Number(readFileSync(pledged, "utf8")))
  say("the bill is more than supporters give now, and /support says they cover it");
process.exit(failed ? 1 : 0);
