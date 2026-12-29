import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { ConvexHttpClient } from "convex/browser";
import { NextRequest, NextResponse } from "next/server";
import { api } from "../../../../convex/_generated/api";
import { loadSnapshot } from "@/data/load";
import { FOCUS_IDS } from "@/data/types";
import { senderAddress } from "@/lib/extension-feedback";

const COOKIE = "__Host-priors-rank",
  DAY = 86_400_000,
  MAX_BYTES = 32_768;
const digest = (secret: string, purpose: string, value: string) =>
  createHmac("sha256", secret).update(`priors:rank:${purpose}:${value}`).digest("hex");
const reply = (status: number) => new NextResponse(null, { status, headers: { "Cache-Control": "private, no-store" } });

/** Reuse a signed ticket for the whole day, including refits and reloads. No sign-in or browser fingerprint. */
function validTicket(ticket: string, secret: string, now: number) {
  const match = /^(\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(ticket);
  if (!match) return false;
  const [, issued, nonce, mac] = match,
    age = now - Number(issued);
  return (
    age >= 0 &&
    age < DAY &&
    timingSafeEqual(Buffer.from(mac), Buffer.from(digest(secret, "ticket", issued + "." + nonce)))
  );
}

/** IPv6 devices can change addresses within a /64. Normalize compressed forms before taking that prefix. */
function networkOf(ip: string | null): string | null {
  if (!ip) return null;
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return null;
  const [start, end] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const left = start ? start.split(":") : [],
    right = end ? end.split(":") : [];
  return [...left, ...Array(8 - left.length - right.length).fill("0"), ...right].slice(0, 4).join(":");
}

async function readFit(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" || !request.body) return null;
  const reader = request.body.getReader(),
    data = new Uint8Array(MAX_BYTES);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    data.set(value, size);
    size += value.length;
  }
  const body = JSON.parse(new TextDecoder().decode(data.subarray(0, size)));
  if (!body || typeof body !== "object") return null;
  const { focus, lineup, weights, strictness, fitScore, exact, snapshotDate } = body;
  const percent = (x: unknown): x is number => typeof x === "number" && x >= 0 && x <= 100;
  if (
    !FOCUS_IDS.includes(focus) ||
    !Array.isArray(lineup) ||
    lineup.length < 2 ||
    lineup.length > 40 ||
    new Set(lineup).size !== lineup.length ||
    !lineup.every((id) => typeof id === "string" && id.length <= 120) ||
    !percent(strictness) ||
    !percent(fitScore) ||
    typeof exact !== "boolean" ||
    typeof snapshotDate !== "string" ||
    !weights ||
    typeof weights !== "object" ||
    Array.isArray(weights) ||
    JSON.stringify(weights).length > 20_000 ||
    !Object.keys(weights).length ||
    !Object.values(weights).every((w) => percent(w) && w > 0)
  )
    return null;
  // Never load a snapshot named by the client. Only a lineup of today's ranked models is eligible.
  const snapshot = await loadSnapshot();
  if (!snapshot || snapshot.date !== snapshotDate) return null;
  const models = new Set(snapshot.models.filter((m) => m.kind === "llm").map((m) => m.id));
  const benchmarks = new Set(snapshot.benchmarks.map((b) => b.id));
  if (!lineup.every((id) => models.has(id)) || !Object.keys(weights).every((id) => benchmarks.has(id))) return null;
  return { focus, lineup, weights, strictness, fitScore, exact, snapshotDate };
}

/** Both steps are best effort. The ranking and builder work even when cookies or the backend are unavailable. */
export async function POST(request: NextRequest) {
  // Next normalizes loopback URLs to localhost. Use the host the browser contacted.
  const host = request.headers.get("host") ?? request.nextUrl.host;
  if (request.headers.get("origin") !== `${request.nextUrl.protocol}//${host}`) return reply(403);
  const secret = process.env.AGENT_SERVER_SECRET,
    url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!secret || !url) return reply(503);
  const step = request.headers.get("x-priors-rank"),
    now = Date.now();
  const ticket = request.cookies.get(COOKIE)?.value ?? "",
    valid = validTicket(ticket, secret, now);
  if (step === "start") {
    const response = reply(204);
    if (!valid) {
      const id = now + "." + randomUUID();
      response.cookies.set(COOKIE, id + "." + digest(secret, "ticket", id), {
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        maxAge: DAY / 1000,
      });
    }
    return response;
  }
  if (step !== "finish" || !valid) return reply(403);
  const address = networkOf(senderAddress(request.headers, !!process.env.PRIORS_CLOUDFLARE));
  if (!address) return reply(503);
  try {
    const fit = await readFit(request);
    if (!fit) return reply(400);
    const browser = digest(secret, "browser", ticket);
    const network = digest(secret, "network", Math.floor(now / DAY) + ":" + address);
    const accepted = await new ConvexHttpClient(url).mutation(api.lineups.record, { ...fit, secret, browser, network });
    return reply(accepted ? 204 : 429);
  } catch (e) {
    if (e instanceof SyntaxError) return reply(400);
    return reply(503);
  }
}
