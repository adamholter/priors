"use client";
import { useCallback, useEffect, useMemo, useState, type SetStateAction } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { draftOf, EMPTY_DRAFT, problemIn, storable, type Draft, type DraftBlock } from "@/lib/creator-draft";
import type { BenchmarkBlock, BenchmarkLink } from "../../../convex/validators";
import { useUndoable } from "@/lib/undoable";

/** The editor copy of a page, as `benchmarkPages.forEditor` returns it. */
export interface EditorCopy {
  handle: string;
  blocks: DraftBlock[];
  description?: string;
  links?: BenchmarkLink[];
  cover?: BenchmarkBlock["image"];
  coverUrl?: string;
  updatedAt: number | null;
}
export type SaveState =
  { kind: "saved" | "dirty" | "saving" | "error" | "conflict" } | { kind: "problem" | "refused"; text: string };
export interface CreatorSession {
  /** The page has been read into the draft. */
  ready: boolean;
  draft: Draft;
  set: (next: SetStateAction<Draft>) => void;
  undo: () => void;
  canUndo: boolean;
  save: SaveState;
  /** After a conflict: take what is on the page now, or put this draft over it. */
  takeTheirs: () => void;
  keepMine: () => void;
  /** Try a save that failed on the way once more. */
  retry: () => void;
}

const PAUSE_MS = 900;
const keyOf = (d: Draft) => JSON.stringify(storable(d));

/**
 * Editing one benchmark's page: a draft with undo that saves itself a moment after the typing stops. Saves go one at a time, each from
 * the version before it. A change made elsewhere (the creator's agent, a co-creator) arrives at once while nothing here is unsaved;
 * otherwise it is a conflict and the creator picks.
 */
export function useCreatorSession(
  benchmarkId: string,
  live: EditorCopy | null | undefined,
  editing: boolean,
): CreatorSession {
  const save = useMutation(api.benchmarkPages.save);
  const { value: draft, set, load, undo, canUndo } = useUndoable<Draft>(() => EMPTY_DRAFT);
  // What the server holds: the version, and the draft it was saved from. Null until the page has been read in.
  const [stored, setStored] = useState<{ base: number | null; key: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // The last save that failed, and the draft it failed on: the next change tries again.
  const [failed, setFailed] = useState<{ key: string; reason: "error" | "conflict" | "refused"; text: string } | null>(
    null,
  );
  const key = keyOf(draft),
    clean = stored?.key === key;
  const problem = useMemo(() => (stored && !clean ? problemIn(draft) : null), [stored, clean, draft]);
  const conflict = failed?.reason === "conflict",
    stuck = conflict || failed?.key === key;

  const adopt = useCallback(
    (copy: EditorCopy) => {
      const next = draftOf(copy);
      load(next);
      setStored({ base: copy.updatedAt, key: keyOf(next) });
      setFailed(null);
    },
    [load],
  );

  // The first copy opens the draft; a later one replaces it only while nothing here is unsaved. Closing the editor lets go of a saved draft.
  const version = live?.updatedAt ?? null;
  useEffect(() => {
    if (!live || saving) return;
    if (editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the server's copy arriving is the external event this follows
      if (!stored || (clean && (version ?? 0) > (stored.base ?? 0))) adopt(live);
    } else if (stored && clean) setStored(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `live` changes with every render of its query; its version is what matters
  }, [version, !!live, editing, stored, clean, saving, adopt]);

  useEffect(() => {
    if (!stored || clean || saving || problem || stuck) return;
    const t = setTimeout(
      async () => {
        setSaving(true);
        try {
          const r = await save({ benchmarkId, base: stored.base, ...storable(draft) });
          if (r.ok) {
            setStored({ base: r.updatedAt, key });
            setFailed(null);
          } else setFailed({ key, reason: r.reason === "conflict" ? "conflict" : "refused", text: r.error });
        } catch (e) {
          console.error("Benchmark page save failed", e);
          setFailed({ key, reason: "error", text: "" });
        } finally {
          setSaving(false);
        }
      },
      editing ? PAUSE_MS : 0,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `draft`, which is a new object on every edit
  }, [key, stored, clean, saving, problem, stuck, editing, benchmarkId, save]);

  const state: SaveState = conflict
    ? { kind: "conflict" }
    : saving
      ? { kind: "saving" }
      : problem
        ? { kind: "problem", text: problem }
        : stuck && failed
          ? failed.reason === "refused"
            ? { kind: "refused", text: failed.text }
            : { kind: "error" }
          : stored && !clean
            ? { kind: "dirty" }
            : { kind: "saved" };

  const unsaved = state.kind !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const takeTheirs = useCallback(() => {
    if (live) adopt(live);
  }, [live, adopt]);
  const keepMine = useCallback(() => {
    setStored((s) => s && { ...s, base: version });
    setFailed(null);
  }, [version]);
  const retry = useCallback(() => setFailed((f) => (f?.reason === "error" ? null : f)), []);
  return { ready: !!stored, draft, set, undo, canUndo, save: state, takeTheirs, keepMine, retry };
}
