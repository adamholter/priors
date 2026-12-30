#!/usr/bin/env node
/**
 * Our own copy of the site's analytics (docs/operations.md, "Our own copy").
 *   npm run analytics                      what people did in the last 7 days
 *   npm run analytics -- 30                the same for 30 days
 *   npm run analytics -- status            how much of PostHog's free allowance is used, and whether PostHog is still keeping events
 *   npm run analytics -- "select ..."      any SQL (SQLite) on the `events` table
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CONFIG = fileURLToPath(new URL("../../edge/analytics/wrangler.jsonc", import.meta.url));
const PROJECT = 649581;
const FREE = { events: 1_000_000, recordings: 5_000 };
/** PostHog's billing month starts on the 16th. */
const CYCLE_DAY = 16;
/** Never copied, so never compared. */
const NOT_COPIED = ["$$heatmap", "$set", "$snapshot", "$$client_ingestion_warning", "$anomaly_score"];

function own(sql) {
  const args = [
    "wrangler",
    "d1",
    "execute",
    "priors-analytics",
    "--remote",
    "--json",
    "--config",
    CONFIG,
    "--command",
    sql,
  ];
  const out = execFileSync("npx", args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
  });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}

async function posthog(query) {
  const key = execFileSync("security", ["find-generic-password", "-s", "posthog-personal-api-key", "-w"])
    .toString()
    .trim();
  const res = await fetch(`https://us.posthog.com/api/projects/${PROJECT}/query/`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query }, refresh: "force_blocking" }),
  });
  if (!res.ok) throw new Error(`PostHog answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).results;
}

async function status() {
  const now = new Date();
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (now.getUTCDate() < CYCLE_DAY ? 1 : 0), CYCLE_DAY),
  );
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, CYCLE_DAY));
  const passed = (now - start) / (next - start);
  const since = start.toISOString().slice(0, 19).replace("T", " ");
  // The last ten minutes are left out: PostHog takes a while to show what it was just sent.
  const until = Date.now() - 600_000;
  const [{ first }] = own("SELECT min(ts) AS first FROM events");
  const from = Math.max(until - 86_400_000, first ?? until);
  const skip = NOT_COPIED.map((e) => `'${e}'`).join(",");
  const between = `event NOT IN (${skip}) AND timestamp >= fromUnixTimestamp64Milli(${from}) AND timestamp < fromUnixTimestamp64Milli(${until})`;
  const [events, recordings, theirs, [ours]] = await Promise.all([
    posthog(`SELECT count() FROM events WHERE timestamp >= '${since}'`),
    posthog(`SELECT uniq(session_id) FROM session_replay_events WHERE start_time >= '${since}'`),
    posthog(`SELECT count() FROM events WHERE ${between}`),
    own(`SELECT count(*) AS n FROM events WHERE ts >= ${from} AND ts < ${until}`),
  ]);
  const used = (name, n, free) =>
    console.log(
      `${name.padEnd(11)} ${n.toLocaleString("en-US")} of ${free.toLocaleString("en-US")} (${Math.round((n / free) * 100)}%), on pace for ${Math.round(n / passed).toLocaleString("en-US")}`,
    );
  console.log(`PostHog's free month, ${start.toISOString().slice(0, 10)} to ${next.toISOString().slice(0, 10)}`);
  used("events", events[0][0], FREE.events);
  used("recordings", recordings[0][0], FREE.recordings);
  const hours = ((until - from) / 3_600_000).toFixed(1);
  console.log(`\nLast ${hours} hours: PostHog kept ${theirs[0][0]} events, our copy has ${ours.n}.`);
  if (ours.n < 50) return console.log("Too few events yet to compare.");
  const share = theirs[0][0] / ours.n;
  if (share < 0.8) console.log("PostHog is dropping events. Use our copy: npm run analytics");
  else if (share > 1.25) {
    console.log("Our copy is missing events. Check the priors-analytics Worker and ANALYTICS_BACKUP_* on Vercel.");
    process.exitCode = 1;
  } else console.log("Both are keeping events.");
}

const visitors = "count(DISTINCT visitor) AS visitors";
function report(days) {
  const where = `ts > ${Date.now() - days * 86_400_000}`;
  const show = (title, sql) => {
    console.log(`\n${title}`);
    console.table(own(sql));
  };
  show(
    "By day (UTC)",
    `SELECT date(ts/1000,'unixepoch') AS day, ${visitors}, count(DISTINCT session) AS sessions, count(*) AS events FROM events WHERE ${where} GROUP BY day ORDER BY day`,
  );
  show(
    "Pages",
    `SELECT path, ${visitors}, count(*) AS views FROM events WHERE ${where} AND event='$pageview' GROUP BY path ORDER BY visitors DESC LIMIT 25`,
  );
  show(
    "Where they came from",
    `SELECT referrer, ${visitors} FROM events WHERE ${where} AND event='$pageview' GROUP BY referrer ORDER BY visitors DESC LIMIT 12`,
  );
  show(
    "What they did",
    `SELECT event, ${visitors}, count(*) AS times FROM events WHERE ${where} GROUP BY event ORDER BY visitors DESC LIMIT 40`,
  );
  show(
    "Clicks and swipes that did nothing, and repeated clicks",
    `SELECT event, path, device, coalesce(label, substr(element,1,60)) AS target, ${visitors} FROM events WHERE ${where} AND event IN ('$dead_click','$dead_swipe','$rageclick') GROUP BY event, path, device, target ORDER BY visitors DESC LIMIT 25`,
  );
  show(
    "Searches with no result",
    `SELECT lower(json_extract(props,'$.query')) AS search, ${visitors} FROM events WHERE ${where} AND event='site_search_query' AND json_extract(props,'$.results')=0 GROUP BY search ORDER BY visitors DESC LIMIT 15`,
  );
  show(
    "Errors",
    `SELECT substr(json_extract(props,'$."$exception_values"'),1,120) AS error, path, ${visitors} FROM events WHERE ${where} AND event='$exception' GROUP BY error, path ORDER BY visitors DESC LIMIT 15`,
  );
}

const [arg = "7"] = process.argv.slice(2);
if (arg === "status") await status();
else if (/^\d+$/.test(arg)) report(Number(arg));
else console.table(own(arg));
