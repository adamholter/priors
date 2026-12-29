"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { OPEN_SEARCH, RUN_COMMAND } from "../SiteSearch";
import type { AskSignal } from "./AskBar";
import type { Command } from "@/lib/ask-commands";
import { askPage } from "./page-remote";

const loadBar = () => import("./AskBar"),
  AskBar = dynamic(loadBar, { ssr: false });
/** A question someone wrote before signing in waits this long for them to come back. */
const DRAFT_KEY = "priors:ask-draft",
  DRAFT_LIFE = 30 * 60_000;

/**
 * Mounts the site's one bar for searching and asking, once, in the root layout. Its code (about 230 KB, mostly
 * the ranking's own arithmetic) comes when it is about to be wanted: the pointer on a search field, ⌘ or Ctrl going down, or, where a ranking is on
 * screen and has brought most of it already, once the page has settled. What is typed before it arrives is kept. "/" opens it where a ranking is on screen; pages with a search box of their own keep the key for that.
 */
export function AskHost() {
  const { isSignedIn } = useAuth(),
    early = useRef<string | null>(null),
    [open, setOpen] = useState(false),
    [signal, setSignal] = useState<AskSignal | null>(null);
  useEffect(() => {
    // Closed with the mouse or by picking a result: the keys belong to the page again.
    if (!open) early.current = null;
    const show = (more: Omit<AskSignal, "n"> = {}) => {
      early.current = more.text ?? "";
      setSignal((s) => ({ n: (s?.n ?? 0) + 1, ...more }));
      setOpen(true);
    };
    const event = (e: Event) => show({ text: (e as CustomEvent<string | undefined>).detail });
    const act = (e: Event) => setSignal((s) => ({ n: (s?.n ?? 0) + 1, command: (e as CustomEvent<Command>).detail }));
    const warm = () => void loadBar();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Meta" || e.key === "Control") {
        warm();
        return;
      }
      // Opened, but its box is not on screen yet to take the keys.
      if (
        early.current != null &&
        !(e.target as HTMLElement | null)?.closest("input,textarea,select,[contenteditable=true]")
      ) {
        if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key.length === 1 || e.key === "Backspace")) {
          e.preventDefault();
          e.stopPropagation();
          early.current = e.key === "Backspace" ? early.current.slice(0, -1) : early.current + e.key;
          const text = early.current;
          setSignal((s) => s && { ...s, text });
          return;
        }
      } else early.current = null;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) {
          early.current = null;
          setOpen(false);
        } else show();
        return;
      }
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        open ||
        !askPage() ||
        (e.target as HTMLElement | null)?.closest("input,textarea,select,[contenteditable=true]") ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      show();
    };
    window.addEventListener(OPEN_SEARCH, event);
    window.addEventListener(RUN_COMMAND, act);
    window.addEventListener("priors:search-warm", warm);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener(OPEN_SEARCH, event);
      window.removeEventListener(RUN_COMMAND, act);
      window.removeEventListener("priors:search-warm", warm);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  useEffect(() => {
    const settle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 2500)),
      drop = window.cancelIdleCallback ?? window.clearTimeout,
      id = settle(
        () => {
          if (askPage()) void loadBar();
        },
        { timeout: 6000 },
      );
    return () => drop(id as number);
  }, []);
  // Back from signing in with a question waiting: it is asked.
  useEffect(() => {
    if (!isSignedIn || /^\/(?:claim|sign-)/.test(location.pathname)) return;
    let draft: { text?: string; at?: number } | null = null;
    try {
      draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
      if (draft) localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage blocked */
    }
    if (!draft?.text || Date.now() - (draft.at ?? 0) > DRAFT_LIFE) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSignal((s) => ({ n: (s?.n ?? 0) + 1, text: draft!.text, send: true }));
    setOpen(true);
  }, [isSignedIn]);
  return signal && <AskBar signal={signal} open={open} setOpen={setOpen} />;
}
