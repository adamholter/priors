import { handle } from "@/mcp/protocol";
import { SERVER_INFO } from "@/mcp/protocol";
import { TOOLS } from "@/mcp/tools";

export const runtime = "nodejs";
export const maxDuration = 60;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "access-control-allow-methods": "POST, GET, OPTIONS",
};
const MAX_BATCH = 20;
const HEAVY = new Set(["fit_ranking", "solve_edit"]);
const tokenOf = (req: Request) =>
  req.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim() || undefined;

/**
 * Remote MCP server (Streamable HTTP, stateless, JSON replies): https://mypriors.com/mcp
 * Public tools work without a header; tools that change a page read `Authorization: Bearer pri_...`.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400, headers: CORS },
    );
  }
  const env = { token: tokenOf(req), origin: new URL(req.url).origin };
  if (Array.isArray(body)) {
    // The optimizers take seconds of CPU each (fit_ranking about 10 to 20 s), so one batch runs at most one of them; the rest are refused.
    let heavy = 0;
    const one = (m: { id?: string | number | null; method?: string; params?: { name?: unknown } } | null) =>
      m?.method === "tools/call" && HEAVY.has(String(m.params?.name)) && heavy++ > 0
        ? Promise.resolve({
            jsonrpc: "2.0" as const,
            id: m.id ?? null,
            error: { code: -32000, message: "Only one fit_ranking or solve_edit call per batch. Send it on its own." },
          })
        : handle(m as never, env);
    const over = body
      .slice(MAX_BATCH)
      .flatMap((m: { id?: string | number | null } | null) =>
        m?.id === undefined
          ? []
          : [
              {
                jsonrpc: "2.0" as const,
                id: m.id,
                error: {
                  code: -32000,
                  message: `At most ${MAX_BATCH} messages per batch. Send the rest on their own.`,
                },
              },
            ],
      );
    const replies = [...(await Promise.all(body.slice(0, MAX_BATCH).map(one))), ...over].filter(Boolean);
    return replies.length
      ? Response.json(replies, { headers: CORS })
      : new Response(null, { status: 202, headers: CORS });
  }
  const reply = await handle(body as never, env);
  return reply ? Response.json(reply, { headers: CORS }) : new Response(null, { status: 202, headers: CORS });
}

/**
 * There is no event stream here, and an agent's client asks for one as soon as it connects. Only a 405 tells it so: any 200 reads as a stream
 * that dropped, and it reconnects at once, forever (83% of the site's requests on 2026-12-22 were this).
 */
export async function GET(req: Request) {
  if (req.headers.get("accept")?.includes("text/event-stream"))
    return new Response(null, { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
  return Response.json(
    { ...SERVER_INFO, transport: "streamable-http", tools: TOOLS.length, docs: "https://mypriors.com/cli" },
    { headers: CORS },
  );
}
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
