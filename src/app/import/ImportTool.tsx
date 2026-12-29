"use client";
import Link from "next/link";
import { useMemo, useState, type DragEvent } from "react";
import { IconFileUpload } from "@tabler/icons-react";
import { importSchema, type ImportPayload } from "@/lib/import";
import { normalizeLabel } from "@/data/normalize";
import { authEnabled } from "@/app/providers";
import { ImportSave } from "./ImportSave";

const LOCAL_KEY = "priors:imports";

/** Drop or paste the JSON an agent (or you) produced. Saves to your page when signed in, otherwise to this browser. */
export function ImportTool() {
  const [text, setText] = useState(""),
    [paste, setPaste] = useState(false),
    [saved, setSaved] = useState(false),
    [failed, setFailed] = useState(false);
  const { parsed, issues } = useMemo(() => {
    if (!text.trim()) return { parsed: null as ImportPayload | null, issues: [] as string[] };
    try {
      const r = importSchema.safeParse(JSON.parse(text));
      return r.success
        ? { parsed: r.data, issues: [] }
        : {
            parsed: null,
            issues: r.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "root"}: ${i.message}`),
          };
    } catch (e) {
      return { parsed: null, issues: [`Not valid JSON: ${(e as Error).message}`] };
    }
  }, [text]);
  const unknown = useMemo(
    () => (parsed?.rows ?? []).filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok).map((r) => r.modelLabel),
    [parsed],
  );
  const change = (t: string) => {
    setText(t);
    setSaved(false);
    setFailed(false);
  };
  const file = async (f?: File | null) => {
    if (f) change(await f.text());
  };
  const drop = {
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      void file(e.dataTransfer.files[0]);
    },
  };
  const saveLocal = () => {
    if (!parsed) return;
    let kept: ImportPayload[] = [];
    try {
      const v: unknown = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]");
      if (Array.isArray(v)) kept = v;
    } catch {
      /* unreadable: start over */
    }
    try {
      localStorage.setItem(
        LOCAL_KEY,
        JSON.stringify([...kept.filter((c) => c.benchmark.id !== parsed.benchmark.id), parsed]),
      );
      setSaved(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  if (parsed)
    return (
      <div className="imp-card" {...drop}>
        <h2>{parsed.benchmark.name}</h2>
        <p className="cap">
          {parsed.benchmark.id} · {parsed.benchmark.unit} · {parsed.benchmark.category}
        </p>
        <p className="imp-about">{parsed.benchmark.description}</p>
        <div className="imp-figs">
          <div>
            <b>{parsed.rows.length}</b>
            <span>rows</span>
          </div>
          <div>
            <b>{parsed.rows.length - unknown.length}</b>
            <span>matched</span>
          </div>
          <div>
            <b>{unknown.length}</b>
            <span>not matched</span>
          </div>
          {!!parsed.missing?.length && (
            <div>
              <b>{parsed.missing.length}</b>
              <span>reported missing by the agent</span>
            </div>
          )}
        </div>
        {unknown.length > 0 && <p className="imp-warn">Unrecognized model labels (ignored): {unknown.join(", ")}</p>}
        <div className="imp-actions">
          {authEnabled && <ImportSave key={text} payload={parsed} />}
          <button type="button" className="stg-primary" onClick={saveLocal}>
            {saved ? "Saved to this browser" : "Use in this browser only"}
          </button>
          {saved && (
            <Link href="/builder" transitionTypes={["nav-back"]}>
              Open the builder →
            </Link>
          )}
          <button
            type="button"
            className="stg-textlink"
            onClick={() => {
              change("");
              setPaste(false);
            }}
          >
            Start over
          </button>
        </div>
        {failed && (
          <p className="imp-warn" role="alert">
            This browser could not save it. Its storage is full or turned off.
          </p>
        )}
      </div>
    );
  return (
    <div className="imp">
      <label className="imp-drop" {...drop}>
        <input
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(e) => {
            void file(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <IconFileUpload size={40} stroke={1.3} aria-hidden="true" />
        <b>Drop your .json file</b>
        <span>or choose one</span>
      </label>
      <button
        type="button"
        className="stg-textlink"
        aria-expanded={paste || !!text}
        onClick={() => setPaste((p) => !p)}
      >
        Paste JSON instead
      </button>
      {(paste || !!text) && (
        <textarea
          aria-label="JSON"
          value={text}
          onChange={(e) => change(e.target.value)}
          rows={12}
          spellCheck={false}
          autoFocus
          placeholder='{ "benchmark": { … }, "rows": [ … ] }'
          className="inp mono imp-area"
          {...drop}
        />
      )}
      {issues.length > 0 && (
        <ul className="imp-issues" role="alert">
          {issues.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
