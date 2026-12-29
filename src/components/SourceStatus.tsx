"use client";
import { useEffect, useRef, useState } from "react";
import { rememberSnapshot, watchSnapshot } from "./snapshot-sync";
import type { Snapshot } from "@/data/types";

/** `open` draws the list without its disclosure, for a place that is already about sources (Calculation settings, Sources tab). */
export function SourceStatus({
  snapshot,
  onSnapshot,
  open,
  visible = true,
}: {
  snapshot: Snapshot;
  onSnapshot: (s: Snapshot) => void;
  open?: boolean;
  visible?: boolean;
}) {
  const [canRefresh, setCanRefresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const received = useRef<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(
    () =>
      watchSnapshot({
        version: snapshot.generatedAt,
        interval: 60_000,
        immediate: received.current !== snapshot.generatedAt,
        onSnapshot: (fresh) => {
          received.current = fresh.generatedAt;
          onSnapshot(fresh);
        },
        onMeta: (data) => {
          setError("");
          setCanRefresh(data.canRefresh);
          setBusy(data.refreshing);
          setChecked(true);
        },
        onError: () => setError("Could not check for updated data."),
      }),
    [snapshot.generatedAt, onSnapshot],
  );
  // Keep the watcher alive while the Sources tab is hidden, without drawing every source.
  if (!visible) return null;
  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/snapshot", { method: "POST", headers: { "x-priors-refresh": "1" } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.snapshot) onSnapshot(rememberSnapshot(data.snapshot));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      setBusy(false);
    }
  };
  const list = (
    <div className={open ? "calc-sources" : "grid gap-2 mt-3"}>
      {canRefresh && (
        <button className="btn-quiet" disabled={busy} onClick={refresh}>
          {busy ? "Scraping live sources…" : "Refresh sources"}
        </button>
      )}
      <p className="cap">Local scrapers check the source sites. Visible pages check for new snapshots every minute.</p>
      {error && <p role="alert">{error}</p>}
      {snapshot.sources.map((s) => (
        <div key={s.sourceId} className="grid gap-0.5">
          <span>
            {s.sourceId} · {s.status} · {s.rowCount} source rows
          </span>
          <span className="cap">
            Fetched {s.fetchedAt.replace("T", " ").slice(0, 19)} UTC
            {s.unknownLabels.length ? ` · ${s.unknownLabels.length} unmatched labels` : ""}
          </span>
          {s.error && <span role="alert">Refresh failed; any retained scores are from an earlier run.</span>}
        </div>
      ))}
    </div>
  );
  if (open)
    return (
      <section className="grid gap-2">
        <h3>Sources · {checked ? new Date(snapshot.generatedAt).toLocaleString() : snapshot.date}</h3>
        {list}
      </section>
    );
  return (
    <details className="mt-4 text-[12px] text-ink-2">
      <summary className="disclosure disclosure-inline cap">
        Sources · {checked ? new Date(snapshot.generatedAt).toLocaleString() : snapshot.date}
      </summary>
      {list}
    </details>
  );
}
