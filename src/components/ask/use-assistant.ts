"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { IndexConfig } from "@/engine";
import { track } from "@/lib/analytics";
import type { AnswerChart } from "@/lib/answer-chart";
import { useAuth } from "@/lib/auth";
import { mixEfforts } from "@/lib/mix-efforts";
import { renamed, replaces } from "@/lib/mix-name";
import { encodeIndex } from "@/lib/url";
import type { AnswerHighlight } from "../AssistantAnswer";
import { useTheme, type ThemeMode } from "../Theme";
import type { Attachment } from "./attachments";
import { askPage, useAskPage, withAskPage, type AskPage, type Change } from "./page-remote";

export type MixView = {
  benchmarks: { id: string; name: string; share: number; was: number }[];
  removed?: { id: string; name: string; was: number }[];
  movedFromOriginal: number;
  ranking: { rank: number; model: string; score: number; was: number | null }[];
};
/** What Undo restores: the mix before the change and, when the theme changed, the previous look. */
type Undo = { config?: IndexConfig; theme?: { id: string; mode: ThemeMode } };
export type Turn = {
  role: "user" | "assistant";
  content: string;
  question?: string;
  suggestions?: string[];
  view?: MixView;
  charts?: AnswerChart[];
  undo?: Undo;
  undone?: boolean;
  error?: boolean;
  /** An answer the bar gave by itself: drawn again from the query, `content` says it in words for the agent and the PDF. */
  local?: string;
  thumbs?: string[];
  files?: string[];
};
type Event =
  | { type: "step"; text: string }
  | {
      type: "done";
      reply: string;
      question?: string;
      suggestions: string[];
      proposal?: { weights: Record<string, number>; required: string[]; view: MixView };
      charts?: AnswerChart[];
      highlight?: string[];
      visibility?: { excludeModels?: string[] };
      theme?: { id?: string; mode?: ThemeMode };
    }
  | { type: "error"; message: string };

const NONE: string[] = [],
  chatKey = (userId: string) => `priors:assistant-chat:${userId}`;
export function load<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
export function store(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked or full */
  }
}

/**
 * The conversation behind the bar. It lives with the bar in the root layout, so it carries on from page to page. Questions about the data
 * run on the ranking that is open, or on the visitor's own (`home`) where none is; a change asked for there opens the data page and lands on it.
 */
export function useAssistant({
  home,
  openData,
  onChanged,
}: {
  home: () => { config: IndexConfig; date: string } | null;
  openData: () => void;
  /** The agent changed what the page shows. */ onChanged: () => void;
}) {
  const { userId } = useAuth(),
    { mode, setMode, siteTheme, setSiteTheme } = useTheme(),
    page = useAskPage();
  const [turns, setTurns] = useState<Turn[]>([]),
    [steps, setSteps] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [owner, setOwner] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null),
    restored = useRef<string | null>(null),
    pictures = useRef(new WeakMap<Turn, string[]>());
  useEffect(() => () => abort.current?.abort(), []);
  // The conversation survives reloads in this browser only (never on our servers). Undo doesn't: the page it undid is gone.
  // Whose conversation is held. Signing out, or in as someone else, drops it before anything else can be sent or stored under the wrong account.
  useEffect(() => {
    const was = restored.current;
    if (was === (userId ?? null)) return;
    restored.current = userId ?? null;
    if (was) {
      abort.current?.abort();
      setSteps([]);
    }
    const saved = userId ? load<Turn[]>(chatKey(userId)) : null,
      own = Array.isArray(saved) ? saved : [];
    setTurns((t) => (was || !t.length ? own : t));
    setOwner(userId ?? null);
  }, [userId]);
  useEffect(() => {
    if (!userId || owner !== userId) return;
    store(chatKey(userId), turns.length ? turns.slice(-40).map((t) => ({ ...t, undo: undefined })) : null);
  }, [turns, userId, owner]);
  const config = page?.config,
    highlight = useMemo<AnswerHighlight>(
      () => ({
        items: config?.highlight ?? NONE,
        set: (items) => apply((c) => ({ ...c, highlight: items.length ? items : undefined })),
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [config?.highlight],
    );

  /**
   * Changes the ranking on screen, bringing the data page up first where there is none, and says what it was before. With `swap` the
   * change can be another ranking altogether: that opens beside one the visitor named, which stays as it was, and gets its own name.
   */
  function apply(
    change: Change,
    before?: (was: IndexConfig, next: IndexConfig, page: AskPage, beside: boolean) => void,
    swap = false,
  ) {
    withAskPage((p) => {
      const was = p.config,
        next = mixEfforts(was, { ...change(was, p), id: was.id }),
        other = swap && replaces(p.snapshot, was, next),
        open = other ? p.openBeside : undefined;
      before?.(was, next, p, !!open);
      (open ?? p.onApply)(renamed(p.snapshot, was, next, p.names, other));
    }, openData);
  }
  /** Undoes a change: back to the ranking it was made on. */
  const restore = (was: IndexConfig) =>
    withAskPage((p) => {
      if (!p.backTo?.(was)) p.onApply({ ...was, id: p.config.id });
    }, openData);

  async function send(text: string, attachments: Attachment[] = []) {
    const message = text.trim() || (attachments.length ? "What does this show?" : "");
    if (!message || busy) return;
    const files = attachments.filter((a) => a.kind === "text"),
      images = attachments.filter((a) => a.kind === "image"),
      said = [message, ...files.map((f) => `Attached file ${f.name}:\n${f.data}`)].join("\n\n").slice(0, 16000);
    const asked: Turn = {
      role: "user",
      content: message,
      ...(images.length ? { thumbs: images.map((i) => i.thumb!) } : {}),
      ...(files.length ? { files: files.map((f) => f.name) } : {}),
    };
    // Kept by turn, not by words: "What does this show?" asked twice is about two pictures.
    if (images.length)
      pictures.current.set(
        asked,
        images.map((i) => i.data),
      );
    const past = turns
      .filter((t) => !t.error)
      .map((t) => ({
        turn: t,
        role: t.role,
        content: (t.role === "assistant"
          ? [
              t.content.replace(
                /\[\[chart:(\d+)\]\]/g,
                (_, n: string) => `(chart: ${t.charts?.[Number(n) - 1]?.title ?? "chart"})`,
              ),
              t.question,
            ]
              .filter(Boolean)
              .join(" ")
          : t.content
        ).slice(0, 4000),
      }));
    const history = [...past, { turn: asked, role: "user" as const, content: said }].slice(-12);
    // A follow-up can still be about the last pictures; older ones stay behind.
    let left = 3;
    const messages = [...history]
      .reverse()
      .map(({ turn, ...m }) => {
        const own = left > 0 ? pictures.current.get(turn)?.slice(0, left) : undefined;
        if (own) left -= own.length;
        return own ? { ...m, images: own } : m;
      })
      .reverse();
    setTurns((t) => [...t, asked]);
    setSteps([]);
    setBusy(true);
    const p = askPage(),
      own = p ? { config: p.config, date: p.date } : home(),
      ctrl = new AbortController();
    abort.current = ctrl;
    try {
      if (!own) throw new Error("Rankings are still loading. Try again in a moment.");
      const before = own.config;
      track("assistant_asked", { handle: !!p?.handle, images: images.length, files: files.length });
      const res = await fetch("/api/assistant", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          index: encodeIndex(before),
          date: own.date,
          handle: p?.handle,
          messages,
          view: { page: p?.handle ? "page" : "builder", theme: siteTheme, mode },
        }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? "The assistant is unavailable right now.");
      }
      const reader = res.body.getReader(),
        decoder = new TextDecoder();
      let buf = "",
        done = false;
      while (!done) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const e = JSON.parse(line) as Event;
          if (e.type === "step") setSteps((s) => (s[s.length - 1] === e.text ? s : [...s, e.text]));
          else if (e.type === "error") {
            setTurns((t) => [...t, { role: "assistant", content: e.message, error: true }]);
            done = true;
          } else {
            const changed = !!e.proposal || !!e.highlight || !!e.visibility,
              theme = e.theme ? { id: siteTheme, mode } : undefined;
            const turn: Turn = {
              role: "assistant",
              content: e.reply,
              question: e.question,
              suggestions: e.suggestions,
              view: e.proposal?.view,
              charts: e.charts?.map((c) => ({ ...c, index: encodeIndex(before) })),
              ...(theme ? { undo: { theme } } : {}),
            };
            setTurns((t) => [...t, turn]);
            if (changed)
              apply(
                (c) => ({
                  ...c,
                  ...(e.proposal ? { weights: e.proposal.weights, required: e.proposal.required } : {}),
                  ...(e.highlight ? { highlight: e.highlight.length ? e.highlight : undefined } : {}),
                  ...(e.visibility
                    ? {
                        excludeModels: e.visibility.excludeModels?.length ? e.visibility.excludeModels : undefined,
                        onlyModels: undefined,
                      }
                    : {}),
                }),
                (was) => setTurns((t) => t.map((x) => (x === turn ? { ...x, undo: { ...x.undo, config: was } } : x))),
                true,
              );
            if (e.theme?.id) setSiteTheme(e.theme.id);
            if (e.theme?.mode) setMode(e.theme.mode);
            if (changed || theme) onChanged();
            done = true;
          }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError"))
        setTurns((t) => [
          ...t,
          { role: "assistant", content: err instanceof Error ? err.message : "Something went wrong.", error: true },
        ]);
    } finally {
      setBusy(false);
      setSteps([]);
      abort.current = null;
    }
  }
  const undo = (i: number) => {
    const u = turns[i]?.undo;
    if (!u) return;
    if (u.config) restore(u.config);
    if (u.theme) {
      setSiteTheme(u.theme.id);
      setMode(u.theme.mode);
    }
    setTurns((list) => list.map((x, j) => (j === i ? { ...x, undone: true } : x)));
  };
  /** Puts an answer the bar worked out by itself into the conversation, so a follow-up can build on it. */
  const answer = (query: string, words: string) =>
    setTurns((t) => [...t, { role: "user", content: query }, { role: "assistant", content: words, local: query }]);
  const clear = () => {
    abort.current?.abort();
    setTurns([]);
    setSteps([]);
  };
  const save = async (name: string, date: string) => {
    const title = `Priors · ${name} · ${date}`,
      { chatDocument, printDocument } = await import("../assistant-print");
    printDocument(chatDocument(turns, { title, index: name, date, url: location.href }), title);
    track("assistant_saved", { turns: turns.length });
  };
  return {
    turns,
    steps,
    busy,
    send,
    stop: () => abort.current?.abort(),
    undo,
    answer,
    clear,
    save,
    apply,
    restore,
    highlight,
  };
}
export type Assistant = ReturnType<typeof useAssistant>;
