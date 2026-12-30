import { BACKUP_COLUMNS, backupRows } from "../../src/lib/analytics-backup";

interface Statement {
  bind(...values: unknown[]): Statement;
  run(): Promise<unknown>;
}
interface Env {
  DB: { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> };
  TOKEN: string;
}

const KEEP_DAYS = 180;
const MAX_BYTES = 1_000_000;
/** A retry carries the same event ids, so a batch the browser sends twice is stored once. */
const INSERT = `INSERT OR IGNORE INTO events (${BACKUP_COLUMNS.map((c) => `"${c}"`).join(", ")}) VALUES (${BACKUP_COLUMNS.map(() => "?").join(", ")})`;

async function read(request: Request): Promise<unknown> {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("too large");
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream("gzip"))).json();
}

/** Our own copy of the site's analytics events, written by the /ingest proxy. Read it with `npm run analytics`. */
const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "POST" || !env.TOKEN || request.headers.get("authorization") !== `Bearer ${env.TOKEN}`)
      return new Response(null, { status: 404 });
    let rows;
    try {
      rows = backupRows(await read(request), request.headers.get("x-visitor-country"), Date.now());
    } catch {
      return new Response(null, { status: 400 });
    }
    if (rows.length)
      await env.DB.batch(rows.map((r) => env.DB.prepare(INSERT).bind(...BACKUP_COLUMNS.map((c) => r[c]))));
    return Response.json({ stored: rows.length });
  },
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await env.DB.prepare("DELETE FROM events WHERE ts < ?")
      .bind(Date.now() - KEEP_DAYS * 86_400_000)
      .run();
  },
};
export default worker;
