import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import { onCurrentAA } from "@/data/aa-index";
import { loadSnapshot } from "@/data/load";
import { mergeImports } from "@/lib/import";
import { decodeIndex } from "@/lib/url";
import type { Profile } from "@/components/page/IndexPage";
import { agentRoutes, runAgent, type AgentEvent } from "@/agent/agent";
import { envKeys } from "@/agent/providers";

export const runtime = "nodejs";
export const maxDuration = 120;

const body = z.object({
  index: z.string().min(3).max(4000),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  handle: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,29}$/i)
    .optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(16000),
        images: z
          .array(
            z
              .string()
              .max(1_000_000)
              .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/),
          )
          .max(3)
          .optional(),
      }),
    )
    .min(1)
    .max(20),
  view: z
    .object({ page: z.enum(["builder", "page"]), theme: z.string().max(40), mode: z.enum(["system", "light", "dark"]) })
    .optional(),
});

/**
 * The assistant (questions, charts, mix changes, highlights, theme). Signed-in only. Streams NDJSON events: {type:"step"} progress lines, then one
 * {type:"done"} with the proposal (or {type:"error"}). The provider keys and the budget secret stay on the server; every model call is
 * pre-authorized against its pool's Convex daily cap. Routes (`agentRoutes`): GPT-6 Luna on OpenAI, then on OpenRouter; Claude Sonnet 5.5
 * first only when AGENT_CLAUDE=on.
 */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Sign in to use the assistant." }, { status: 401 });
  const routes = agentRoutes(envKeys(), process.env),
    secret = process.env.AGENT_SERVER_SECRET,
    convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!routes.length || !secret || !convexUrl)
    return Response.json({ error: "The assistant isn't configured." }, { status: 503 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  const { index, date, handle, messages, view } = parsed.data;
  if (messages[messages.length - 1].role !== "user")
    return Response.json({ error: "Invalid request." }, { status: 400 });

  const convex = new ConvexHttpClient(convexUrl);
  const gate = await convex.mutation(api.agentBudget.begin, { secret, userId });
  if (!gate.ok)
    return Response.json(
      {
        error:
          gate.reason === "user-limit"
            ? "You've used today's assistant requests. They reset at midnight UTC."
            : "The assistant has reached today's usage limit. It resets at midnight UTC.",
      },
      { status: 429 },
    );

  let snapshot = await loadSnapshot(date);
  if (!snapshot) return Response.json({ error: "Benchmark data unavailable." }, { status: 404 });
  if (handle) {
    const profile = (await convex.query(api.profiles.byHandle, { handle })) as Profile | null;
    if (profile?.imports?.length) snapshot = mergeImports(snapshot, profile.imports).snapshot;
  }
  const asked = decodeIndex(index, "assistant"),
    config = asked && onCurrentAA(snapshot, asked);
  if (!config || !Object.keys(config.weights).length)
    return Response.json({ error: "Invalid index." }, { status: 400 });

  const encoder = new TextEncoder();
  // The day the open reservation came from: a call that ends after midnight UTC settles there. One call runs at a time. (Older functions answer `true`.)
  let day: string | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: AgentEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runAgent({
          snapshot: snapshot!,
          config,
          history: messages,
          view,
          routes,
          signal: req.signal,
          // Provider and model only: shows in Vercel's logs which route answered and when a request fell back.
          onRoute: (r) => console.info(`assistant route: ${r.provider} ${r.model}`),
          referer: new URL(req.url).origin,
          emit,
          budget: {
            reserve: async (estimateUsd, pool) => {
              const held = await convex.mutation(api.agentBudget.reserve, { secret, estimateUsd, pool });
              day = typeof held === "string" ? held : undefined;
              return !!held;
            },
            settle: async (estimateUsd, actualUsd, pool) => {
              await convex.mutation(api.agentBudget.settle, {
                secret,
                userId,
                estimateUsd,
                actualUsd,
                pool,
                ...(day ? { day } : {}),
              });
            },
          },
        });
      } catch {
        emit({ type: "error", message: "Something went wrong. Your index wasn't changed." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
