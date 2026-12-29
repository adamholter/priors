"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { IndexConfig } from "@/engine";
import type { RankedVariant } from "@/engine";
import type { Snapshot } from "@/data/types";

export type Change = (c: IndexConfig, page: AskPage) => IndexConfig;
/** What a page with a ranking on it (the data page, a published page) lets the ask bar read and change. */
export interface AskPage {
  config: IndexConfig;
  onApply: (c: IndexConfig) => void;
  /** Where several rankings can be open: puts one beside this, and its undo, which closes this one when the ranking it came from is still open as it was. */
  openBeside?: (c: IndexConfig) => void;
  backTo?: (was: IndexConfig) => boolean;
  date: string;
  handle?: string;
  snapshot: Snapshot;
  rows: RankedVariant[];
  /** Every model the view could show, and those it leaves out by itself (older versions). */
  pool: string[];
  autoHidden: string[];
  /** The names of the visitor's other open mixes. */
  names: string[];
  openMix?: () => void;
}

let page: AskPage | null = null,
  waiting: ((p: AskPage) => void) | null = null;
const listeners = new Set<() => void>(),
  subscribe = (f: () => void) => {
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  };
const put = (p: AskPage | null) => {
  page = p;
  listeners.forEach((f) => f());
};
export const askPage = () => page;
export const useAskPage = () => useSyncExternalStore(subscribe, askPage, () => null);

/** The page offers itself on every draw, so the bar always holds the current one. */
export function useOfferAskPage(p: AskPage | null) {
  useEffect(() => {
    if (p) put(p);
  });
  useEffect(() => {
    // A change asked for on another page waits for this one. The data page restores the visitor's own mixes a frame after it mounts, so the change goes on top of those.
    const t = window.setTimeout(() => {
      const go = waiting;
      if (go && page) {
        waiting = null;
        go(page);
      }
    }, 250);
    return () => {
      window.clearTimeout(t);
      put(null);
    };
  }, []);
}
/** Runs once the data page is on screen: now when a ranking is, else after `open` has brought it up. */
export function withAskPage(run: (p: AskPage) => void, open: () => void) {
  if (page) run(page);
  else {
    waiting = run;
    open();
  }
}
