import { BACKUP_COLUMNS, backupRows, MAX_COPY_BYTES, readCapped } from "../../src/lib/analytics-backup";

interface Statement {
  bind(...values: unknown[]): Statement;
  run(): Promise<unknown>;
}
interface Env {
  DB: { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> };
  TOKEN: string;
}

const KEEP_DAYS = 180;
/** A normal batch unzips to about 10 times its size. The proxy is public, so a body made to unzip to gigabytes stops here. */
const MAX_UNZIPPED_BYTES = 8_000_000;
/** A retry carries the same event ids, so a batch the browser sends twice is stored once. */
const INSERT = `INSERT OR IGNORE INTO events (${BACKUP_COLUMNS.map((c) => `"${c}"`).join(", ")}) VALUES (${BACKUP_COLUMNS.map(() => "?").join(", ")})`;

async function read(request: Request): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length")) > MAX_COPY_BYTES) throw new Error("too large");
  const bytes = await readCapped(request.body, MAX_COPY_BYTES);
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const plain = zipped
    ? await readCapped(new Response(bytes).body!.pipeThrough(new DecompressionStream("gzip")), MAX_UNZIPPED_BYTES)
    : bytes;
  return JSON.parse(new TextDecoder().decode(plain));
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
