import { useCallback, useEffect, useMemo, useState } from "react";
import type { IndexConfig } from "@/engine";
import { pageLayout, removeIndex } from "@/lib/page-layout";
import { tidyProfile, type Profile, type Section } from "./profile";

/** The page as it stands, with every way its owner changes it and the undo list. `editing` turns the undo key on. */
export function useProfileEdits(profile: Profile, editing: boolean) {
  const [{ p, history }, setPage] = useState(() => ({ p: tidyProfile(profile), history: [] as Profile[] }));
  const setP = useCallback(
    (next: Profile | ((now: Profile) => Profile)) =>
      setPage((s) => ({ ...s, p: typeof next === "function" ? next(s.p) : next })),
    [],
  );
  // The page without what its owner changed while only looking: editing starts from this, so a model hidden for a moment is never saved.
  const [savedPage, setSavedPage] = useState(p);
  const [prevProfile, setPrevProfile] = useState(profile);
  if (profile !== prevProfile) {
    const next = tidyProfile(profile);
    setPrevProfile(profile);
    setP(next);
    setSavedPage(next);
  }
  // An edit: the page before it goes on the undo list. Edits write their own field on the page as it is now, so one that arrives before the last is drawn does not undo it.
  const change = useCallback(
    (edit: (now: Profile) => Profile) => setPage((s) => ({ p: edit(s.p), history: [...s.history.slice(-49), s.p] })),
    [],
  );
  // Pages show some sections without saving them (see pageLayout); editing makes them real, movable sections.
  const pageSections = useMemo(() => pageLayout(p.indices, p.sections), [p.sections, p.indices]);
  // A section keeps its last drawing while the owner types elsewhere (EditedSection), so what its controls call takes the page as it is now, never the one they were drawn with.
  const patchSection = useCallback(
    (id: string, patch: Partial<Section>) =>
      change((now) => ({
        ...now,
        sections: pageLayout(now.indices, now.sections).map((x) => (x.id === id ? { ...x, ...patch } : x)),
      })),
    [change],
  );
  const undo = useCallback(
    () =>
      setPage((s) => (s.history.length ? { p: s.history[s.history.length - 1], history: s.history.slice(0, -1) } : s)),
    [],
  );
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z" &&
        !e.shiftKey &&
        !(e.target as HTMLElement)?.closest("input,textarea")
      ) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, undo]);
  const setSections = (sections: Section[]) => change((now) => ({ ...now, sections }));
  const moveSection = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...pageSections];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    setSections(next);
  };
  const addSection = (
    kind: Exclude<Section["kind"], "history">,
    at: number,
    tab?: { indexId?: string; benchmarkId?: string },
  ) => {
    const next = [...pageSections];
    // With several indices a new section belongs to the open tab; on a one-index page text and tables stay page-wide.
    next.splice(at, 0, {
      id: `${kind}-${crypto.randomUUID().slice(0, 8)}`,
      kind,
      ...(kind === "rankings" || kind === "pareto" || kind === "speed" || kind === "gallery" || p.indices.length > 1
        ? { indexId: tab?.indexId }
        : {}),
      ...(kind === "benchmark" ? { benchmarkId: tab?.benchmarkId } : {}),
    });
    setSections(next);
  };
  const patchIndex = (id: string, patch: Partial<IndexConfig>) =>
    change((now) => ({ ...now, indices: now.indices.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const moveIndex = (id: string, by: number) => {
    const from = p.indices.findIndex((i) => i.id === id),
      to = from + by;
    if (from < 0 || to < 0 || to >= p.indices.length) return;
    const indices = [...p.indices];
    indices.splice(to, 0, ...indices.splice(from, 1));
    change((now) => ({ ...now, indices }));
  };
  /** Returns the index to show in its place. */
  const dropIndex = (id: string) => {
    if (p.indices.length < 2) return undefined;
    const next = removeIndex(p.indices, pageSections, id);
    change((now) => ({ ...now, ...next }));
    return next.indices[0].id;
  };
  return {
    p,
    setP,
    savedPage,
    setSavedPage,
    change,
    canUndo: history.length > 0,
    undo,
    pageSections,
    patchSection,
    setSections,
    moveSection,
    addSection,
    patchIndex,
    moveIndex,
    dropIndex,
  };
}
