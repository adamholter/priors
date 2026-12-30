"use client";
/** The end of a ranking: the screen goes to your number one, beside the share card and what comes next. */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { FitUpdate } from "@/onboarding/optimizer";
import { rankingSimilarity } from "@/onboarding/ranking-metric";
import { ShareButton, ShareLinks } from "@/components/ShareActions";
import "@/components/share-menu.css";
import { track } from "@/lib/analytics";
import { clearIntent } from "@/lib/publish-intent";
import type { IndexConfig } from "@/engine";
import { Arrow, CloseButton, Mark, labStyle, type Describe } from "./parts";
import { PublishStep } from "./PublishStep";
import { takeOn } from "./take";

/** The share card, with the top three standing in until it arrives. */
function Card({ url, top }: { url: string; top: string[] }) {
  const [state, setState] = useState({ url: "", loaded: false, failed: false, retry: 0 });
  const mine = state.url === url ? state : { url, loaded: false, failed: false, retry: 0 };
  const img = useRef<HTMLImageElement>(null);
  // A card that finished loading before React attached its handler would otherwise never appear.
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth) {
      const id = requestAnimationFrame(() => setState((s) => ({ ...s, url, loaded: true, failed: false })));
      return () => cancelAnimationFrame(id);
    }
  }, [url, mine.retry]);
  return (
    <div className="ob-card" aria-busy={!mine.loaded && !mine.failed}>
      {!mine.loaded && !mine.failed && (
        <div className="ob-card-wait">
          <span>My priors</span>
          <ol>
            {top.slice(0, 3).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ol>
        </div>
      )}
      <img
        ref={img}
        key={`${url}${mine.retry}`}
        src={mine.retry ? `${url}&retry=${mine.retry}` : url}
        alt={`Your ranking: ${top.join(", ")}`}
        width={1200}
        height={630}
        onLoad={() => setState({ ...mine, loaded: true, failed: false })}
        onError={() => setState({ ...mine, loaded: false, failed: true })}
        style={{ opacity: mine.loaded ? 1 : 0 }}
      />
      {mine.failed && (
        <p role="alert" className="ob-card-wait">
          The image could not load.{" "}
          <button type="button" onClick={() => setState({ ...mine, failed: false, retry: mine.retry + 1 })}>
            Retry
          </button>
        </p>
      )}
    </div>
  );
}

export type PublishMode = "off" | "guest" | "account";

export function Finish({
  update,
  info,
  cardUrl,
  resultUrl,
  publicUrl,
  publishMode,
  reference,
  referenceLabel = "this page",
  baseline,
  baselineLabel,
  index,
  onEdit,
  onClose,
}: {
  update: FitUpdate;
  info: Describe;
  cardUrl: string;
  resultUrl: string;
  publicUrl: string;
  publishMode: PublishMode;
  reference?: string[];
  referenceLabel?: string;
  baseline: string[];
  baselineLabel: string;
  /** The fitted index, to publish. */ index: IndexConfig;
  /** Back to the list, to reorder it and search again. */ onEdit: () => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");
  const [naming, setNaming] = useState(false);
  const optional = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (naming) optional.current?.scrollIntoView({ block: "nearest" });
  }, [naming]);
  const mine = update.ranking.map((r) => r.modelId),
    name = (id: string) => info(id).name,
    top = mine.slice(0, 5).map(name);
  const similarity = reference ? rankingSimilarity(mine, reference) : null;
  const take = takeOn(mine, baseline, name, baselineLabel);
  const first = info(mine[0]);
  const account = publishMode === "account";
  const explore = (
    <Link
      className="ob-ghost"
      href={resultUrl as "/builder"}
      onClick={() => {
        clearIntent();
        if (account) track("publish_declined", { from: "onboarding" });
      }}
    >
      {account ? "Explore privately" : "Explore your index"} <Arrow />
    </Link>
  );
  const sharing = { imageUrl: cardUrl, link: publicUrl, from: "onboarding", onMessage: setMessage };
  const share = (
    <ShareButton {...sharing} top={top} note={take.hook} className={account ? "ob-ghost" : "primary-action"} />
  );
  return (
    <div className="ob-finish-grid">
      <div className="ob-finish-hero" style={labStyle(first)}>
        <div className="ob-champ">
          <Mark m={first} size={132} />
          <p>
            <span>#1</span>
            {first.name}
          </p>
        </div>
        {take.lines.length > 0 && (
          <ul>
            {take.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="ob-finish-body">
        <div>
          <p className="ob-finish-cap num">
            {update.exactMatch ? "Order matched" : `Closest fit, ${Math.round(update.fitScore)}%`} ·{" "}
            {update.benchmarkCount} benchmarks
          </p>
          <h2 id="done-heading">
            Your index <em>is ready.</em>
          </h2>
        </div>
        <Card url={cardUrl} top={top} />
        <div className="finish-links">
          <button type="button" className="text-control" onClick={onEdit}>
            Change the order
          </button>
          <div>
            <ShareLinks {...sharing} />
          </div>
        </div>
        {similarity !== null && reference && (
          <p className="finish-comparison">
            <strong>{Math.round(similarity)}% similarity</strong> to {referenceLabel}.
            {mine[0] !== reference[0] && <> Different #1: {info(reference[0]).name}.</>}
          </p>
        )}
        {message && (
          <p className="share-status" role="status">
            {message}
          </p>
        )}
        {account ? (
          <>
            <PublishStep index={index} />
            <div className="finish-more">
              {share}
              {explore}
            </div>
          </>
        ) : (
          <>
            <div className="finish-actions">
              {share}
              {explore}
            </div>
            {publishMode === "guest" && (
              <div ref={optional} className="ob-optional-publish">
                <button
                  type="button"
                  className="text-control"
                  aria-expanded={naming}
                  onClick={() => setNaming(!naming)}
                >
                  Publish a page <span aria-hidden="true">{naming ? "−" : "+"}</span>
                </button>
                <span>Requires sign-in</span>
                {naming && <PublishStep index={index} />}
              </div>
            )}
          </>
        )}
      </div>
      <CloseButton onClose={onClose} label="Close result" />
    </div>
  );
}
