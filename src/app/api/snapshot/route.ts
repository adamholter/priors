import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { liveCore, loadSnapshot } from "@/data/load";
import { clientSnapshot } from "@/data/client-snapshot";
import { coreBody } from "@/data/core-body";
import type { Snapshot } from "@/data/types";
import { DATA_TAG_HEADER } from "@/lib/data-cache-tag";
import { FROM_HEADER, HELD, nothingNew } from "@/lib/core-delta";
import { matchesETag } from "@/lib/etag";
import { jsonStream } from "@/lib/json-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const run = promisify(execFile);
const state = globalThis as typeof globalThis & { priorsRefresh?: Promise<void> };
const localRefresh = process.env.NODE_ENV === "development" && !process.env.VERCEL;

// loadSnapshot shares immutable objects until the data changes. Reuse the encoded bytes
// while that object lives, with a fresh response stream (and CDN compression) per request.
const packedBodies = new WeakMap<Snapshot, ArrayBuffer>();
function packedBody(snapshot: Snapshot) {
  let bytes = packedBodies.get(snapshot);
  if (!bytes) {
    bytes = coreBody(snapshot).buffer;
    packedBodies.set(snapshot, bytes);
  }
  return bytes;
}

/** The unpacked datasets, 11 to 23 MB of JSON. */
const large = (value: Record<string, unknown>, headers: Record<string, string>) =>
  new Response(jsonStream(value), { headers: { ...headers, "Content-Type": "application/json" } });

export async function GET(req: Request) {
  const url = new URL(req.url);
  const view = url.searchParams.get("view");
  const date = url.searchParams.get("date") ?? undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return NextResponse.json({ error: "Invalid snapshot date." }, { status: 400 });
  const packed = view === "core" && url.searchParams.get("packed") === "2";
  const live = !date && (packed || view === "meta") ? await liveCore() : null;
  // The dataset this browser has, from its cookie (`rewrites()` in next.config.ts): it is sent only what changed since.
  const held = live && url.searchParams.get(HELD);
  const requestedVersion = url.searchParams.get("version");
  async function respond(snapshot: Snapshot | NonNullable<typeof live>) {
    if (requestedVersion && requestedVersion !== snapshot.generatedAt)
      return NextResponse.json({ error: "Snapshot changed. Reload to see the latest data." }, { status: 409 });
    if (view === "meta")
      return NextResponse.json(
        {
          date: snapshot.date,
          generatedAt: snapshot.generatedAt,
          refreshing: !!state.priorsRefresh,
          canRefresh: localRefresh,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    const etag = `"${snapshot.generatedAt}${packed ? "-p2-" + (process.env.PRIORS_CORE_VERSION ?? "dev") : ""}${held ? `-${held}` : ""}"`;
    // An address that names its version never changes, so the CDN keeps it for the day; this file is most of what the server sends.
    const headers = {
      ETag: etag,
      "Cache-Control": `public, max-age=0, s-maxage=${requestedVersion ? 86_400 : 60}, stale-while-revalidate=300`,
      ...DATA_TAG_HEADER,
    };
    if (view === "core" && matchesETag(req, etag)) return new Response(null, { status: 304, headers });
    if (packed) {
      const delta =
        held && "delta" in snapshot
          ? snapshot.hash?.startsWith(held)
            ? JSON.stringify(nothingNew(snapshot.hash))
            : await snapshot.delta(held)
          : null;
      if (delta)
        return new Response(delta, {
          headers: { ...headers, "Content-Type": "application/json", [FROM_HEADER]: held! },
        });
      const bytes = "body" in snapshot ? await snapshot.body() : packedBody(snapshot);
      return bytes && new Response(bytes, { headers: { ...headers, "Content-Type": "application/json" } });
    }
    if ("body" in snapshot) return null;
    if (view === "core") return large({ snapshot: clientSnapshot(snapshot) }, headers);
    return large(
      { snapshot, refreshing: !!state.priorsRefresh, canRefresh: localRefresh },
      { "Cache-Control": "no-store" },
    );
  }
  const hit = live && (!requestedVersion || requestedVersion === live.generatedAt) && (await respond(live));
  if (hit) return hit;
  const snapshot = await loadSnapshot(date);
  return snapshot ? (await respond(snapshot))! : NextResponse.json({ error: "Snapshot not found." }, { status: 404 });
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get("host") ?? url.host;
  const origin = req.headers.get("origin");
  const loopback = ["localhost", "127.0.0.1", "[::1]"];
  const hostname = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  if (
    !localRefresh ||
    !loopback.includes(hostname) ||
    (origin && origin !== `${url.protocol}//${host}`) ||
    req.headers.get("x-priors-refresh") !== "1"
  ) {
    return NextResponse.json(
      { error: "Source refresh is available only on the local development server." },
      { status: 403 },
    );
  }
  if (!state.priorsRefresh) {
    state.priorsRefresh = run(
      process.execPath,
      [path.resolve("node_modules/tsx/dist/cli.mjs"), path.resolve("scripts/scrape/build.ts")],
      {
        cwd: process.cwd(),
        timeout: 300_000,
        maxBuffer: 2 * 1024 * 1024,
      },
    )
      .then(() => undefined)
      .finally(() => {
        state.priorsRefresh = undefined;
      });
  }
  try {
    await state.priorsRefresh;
    return GET(new Request(`${url.origin}/api/snapshot?view=core`));
  } catch {
    return NextResponse.json(
      { error: "Refresh failed. The last successful snapshot is still available." },
      { status: 502 },
    );
  }
}
