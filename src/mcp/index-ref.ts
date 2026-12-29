import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { onCurrentAA } from "@/data/aa-index";
import { loadSnapshot } from "@/data/load";
import { mergeImports } from "@/lib/import";
import { findTab } from "@/lib/page-layout";
import { decodeIndex } from "@/lib/url";
import { defaultConfig, type IndexConfig } from "@/engine";
import type { Snapshot } from "@/data/types";

/** Where a tool's index comes from: a config object, an `i=` link value, a `url`, or a published page (`@handle`, with its own imported benchmarks). */
export const INDEX_PARAM = {
  description:
    'Which index to use. Omit for the default General frontier index. Pass a handle ("@adamholter" or "@adamholter/coding" for one of that page\'s indices), a mypriors.com link, an encoded index string (the `i=` value of a link), or an index object { name, weights: { benchmarkId: weight }, ...any IndexConfig field }. An object is merged onto the default, so only changes need to be given.',
  anyOf: [{ type: "string" }, { type: "object" }],
};

export class ToolError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export const convex = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) throw new ToolError("Convex is not configured on this server.", 500);
  return new ConvexHttpClient(url);
};

/** What a refused `agentApply` says to its caller. Convex hides the text of a plain Error in production, so an unknown token and a real failure look alike. */
export function applyFailure(e: unknown): ToolError {
  const msg = e instanceof Error ? e.message : String(e);
  if (/Server Error/.test(msg) && !/Uncaught|ConvexError/.test(msg))
    return new ToolError(
      "The server refused this. The usual cause is a token that was replaced or revoked: mint a new one on your page under Edit page, Agent access.",
      401,
    );
  const said = (e as { data?: unknown }).data; // a ConvexError carries its text whole
  return new ToolError(
    typeof said === "string" ? said : msg.replace(/^[\s\S]*?Uncaught (?:Convex)?Error:\s*/, "").split("\n")[0],
    /Invalid token/.test(msg) ? 401 : /not a verified creator/.test(msg) ? 403 : 400,
  );
}

export async function publicPage(handle: string) {
  return (await convex().query(api.profiles.byHandle, { handle: handle.replace(/^@/, "").toLowerCase() })) as {
    handle: string;
    displayName: string;
    indices: IndexConfig[];
    imports?: { benchmark: Record<string, unknown>; rows: Record<string, unknown>[] }[];
    [k: string]: unknown;
  } | null;
}

/** Tab names as this API used to write them, for references already in use. The site's own keys (`findTab`) come first. */
const oldSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

interface Resolved {
  snapshot: Snapshot;
  config: IndexConfig;
  page?: string;
  unknownImports: string[];
}

/** The snapshot (with a page's imports merged in, when the index names a page) and the index config to use. */
export async function resolveIndex(ref: unknown, date?: string): Promise<Resolved> {
  const found = await readIndex(ref, date);
  return { ...found, config: onCurrentAA(found.snapshot, found.config) };
}

async function readIndex(ref: unknown, date?: string): Promise<Resolved> {
  const base = await loadSnapshot(date);
  if (!base) throw new ToolError("Benchmark data is unavailable.", 503);
  const fallback = defaultConfig(base);
  if (ref == null || ref === "") return { snapshot: base, config: fallback, unknownImports: [] };
  if (typeof ref === "object") {
    // default_index returns { index, settings, benchmarks }: accept that whole result back.
    const wrapped = ref as { index?: unknown; weights?: unknown };
    const o = (
      !wrapped.weights && wrapped.index && typeof wrapped.index === "object" ? wrapped.index : ref
    ) as Partial<IndexConfig>;
    if (o.weights && typeof o.weights !== "object")
      throw new ToolError("index.weights must be an object of benchmarkId to weight.");
    const config = {
      ...fallback,
      ...o,
      weights: o.weights ?? fallback.weights,
      required: o.required ?? [],
      id: o.id ?? "mcp",
      name: o.name ?? "Custom",
    } as IndexConfig;
    if (!Object.values(config.weights).some((w) => Number(w) > 0))
      throw new ToolError("index.weights needs at least one benchmark with a positive weight.");
    return { snapshot: base, config, unknownImports: [] };
  }
  const s = String(ref).trim();
  let link = /^https?:\/\//i.test(s) && URL.canParse(s) ? new URL(s) : null;
  const short = link?.pathname.match(/^\/s\/([^/]+)\/?$/)?.[1];
  if (short) {
    const path = await convex().query(api.shortLinks.resolve, { slug: short });
    if (!path) throw new ToolError("That short link does not exist.", 404);
    link = new URL(path, "https://mypriors.com");
  }
  // A link's `i` is already decoded once by `searchParams`. On its own the value may still be escaped, unless its `|` separators show.
  const linked = link?.searchParams.get("i");
  if (!linked && (link || s.startsWith("@"))) {
    const [handle, which] = link
      ? [link.pathname.split("/").filter(Boolean)[0], link.searchParams.get("hi")]
      : s.slice(1).split("/");
    if (!handle) throw new ToolError("That link has no index in it.");
    const page = await publicPage(handle);
    if (!page) throw new ToolError(`No page at @${handle}.`, 404);
    const pick = which
      ? (findTab(page.indices, which) ?? page.indices.find((x) => oldSlug(x.name) === oldSlug(which)))
      : page.indices[0];
    if (!pick)
      throw new ToolError(
        `@${handle} has no index "${which}". It has: ${page.indices.map((x) => x.id).join(", ")}.`,
        404,
      );
    const merged = mergeImports(base, (page.imports ?? []) as never);
    return { snapshot: merged.snapshot, config: pick, page: page.handle, unknownImports: merged.unknown };
  }
  const bare = s.split("&")[0];
  const decoded = decodeIndex(
    linked ?? (bare.includes("|") ? bare : new URLSearchParams(`i=${bare}`).get("i")!),
    "mcp",
  );
  if (!decoded) throw new ToolError("Could not read that index. Pass an object, a @handle or an `i=` link value.");
  return { snapshot: base, config: decoded, unknownImports: [] };
}
