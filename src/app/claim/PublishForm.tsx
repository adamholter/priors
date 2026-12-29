"use client";
import { useMemo, useRef, useState } from "react";
import { RankColumns } from "@/components/RankColumns";
import { useCoreSnapshot } from "@/components/use-core-snapshot";
import { Wordmark } from "@/components/Wordmark";
import { computeIndex, DATA_PAGE_VIEW, rankingRows, type IndexConfig } from "@/engine";
import { avatarSrc } from "@/lib/avatar";
import { cleanHandle } from "@/lib/publish-intent";
import "./publish-form.css";

/** Models in the preview's ranking: the first screen of a page. */
const SHOWN = 10;

/** The address to publish at, over the page as it will look there. `free` is undefined while the address is being checked. */
export function PublishForm({
  handle,
  setHandle,
  free,
  like,
  busy,
  error,
  onPublish,
  name,
  avatarUrl,
  indices,
}: {
  handle: string;
  setHandle: (handle: string) => void;
  free: boolean | undefined;
  like: string[];
  busy: boolean;
  error: string | null;
  onPublish: () => void;
  name: string;
  avatarUrl?: string;
  indices: IndexConfig[];
}) {
  const checked = handle.length < 2 ? undefined : free;
  return (
    <main className="ph-no-capture pf">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (checked && !busy) onPublish();
        }}
      >
        <div className="pf-top">
          <Wordmark size={26} />
          <h1>{indices.length ? "Publish your ranking" : "Claim your page"}</h1>
        </div>
        <div className="pf-field">
          <div className="pf-line">
            <label className="pf-input">
              <span className="mono">mypriors.com/</span>
              <input
                autoFocus
                value={handle}
                onChange={(e) => setHandle(cleanHandle(e.target.value))}
                aria-label="Your handle"
                aria-describedby="pf-status"
                className="handle-input mono"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </label>
            <button className="btn pf-go" disabled={busy || !checked}>
              {busy ? "Publishing…" : "Publish"}
            </button>
          </div>
          <div className="pf-check">
            <span id="pf-status" role="status" data-free={checked || undefined}>
              {checked === undefined ? "" : checked ? "Available" : "Taken or not allowed"}
            </span>
            {checked === false &&
              like.map((h) => (
                <button key={h} type="button" className="mono" onClick={() => setHandle(h)}>
                  {h}
                </button>
              ))}
            {indices.length > 0 && checked !== false && <span className="pf-listed">Listed on Explore</span>}
          </div>
          {error && (
            <p role="alert" className="pf-error">
              {error}
            </p>
          )}
        </div>
      </form>
      <section className="pf-page" aria-label="Your page">
        <div className="pf-page-bar">
          <Wordmark size={20} />
          <span className="mono pf-cut">/ {handle}</span>
        </div>
        <div className="pf-page-in">
          <div className="pf-who">
            {avatarUrl ? (
              <img src={avatarSrc(avatarUrl, 72)} alt="" width={72} height={72} />
            ) : (
              <span className="pf-face serif" aria-hidden="true">
                {name[0]}
              </span>
            )}
            <div>
              <h2 className="pf-cut">{name}</h2>
              <p className="mono pf-cut">mypriors.com/{handle}</p>
            </div>
          </div>
          {indices.length > 0 && <Ranking indices={indices} />}
        </div>
      </section>
    </main>
  );
}

/** The page's rankings, one at a time as its tabs show them. */
function Ranking({ indices }: { indices: IndexConfig[] }) {
  const { snapshot, error } = useCoreSnapshot(),
    [at, setAt] = useState(0),
    list = useRef<HTMLDivElement>(null),
    index = indices[at] ?? indices[0];
  const rows = useMemo(
    () =>
      snapshot &&
      rankingRows(computeIndex(snapshot, { ...index, variants: "all" }, DATA_PAGE_VIEW).ranked, index).slice(0, SHOWN),
    [snapshot, index],
  );
  return (
    <>
      {indices.length > 1 ? (
        <div className="pf-tabs" role="group" aria-label="Rankings">
          {indices.map((x, i) => (
            <button key={i} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
              {x.name}
            </button>
          ))}
        </div>
      ) : (
        <h3>{index.name}</h3>
      )}
      {/* A picture of the page: its columns do not leave this one. */}
      {snapshot && rows
        ? rows.length > 0 && (
            <div onClickCapture={(e) => e.preventDefault()}>
              <RankColumns
                ranked={rows}
                rows={rows}
                labs={snapshot.labs}
                limit={SHOWN}
                expanded={false}
                onToggle={() => {}}
                showEffort={false}
                href={(r) => `/models/${encodeURIComponent(r.model.id)}`}
                listRef={list}
              />
            </div>
          )
        : !error && <div className="load-bar pf-wait" />}
    </>
  );
}
