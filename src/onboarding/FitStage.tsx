"use client";
/** The search and its result: the lines from your order to the fit's, the monitor, the mix as it forms, and what finishing leads to. */
import Link from "next/link";
import type { CSSProperties } from "react";
import type { PublishMode } from "./Finish";
import type { FitUpdate } from "./optimizer";
import { Arrow, Foot, StepLine, type Describe } from "./parts";
import { SearchMonitor } from "./SearchMonitor";
import { Slope } from "./Slope";

const phaseNames = {
  preparing: "Reading the evidence",
  searching: "Searching the combinations",
  simplifying: "Keeping what matters",
  complete: "Your index, found",
};
export type MixRow = { id: string; name: string; share: number; preferred: boolean; reason?: string };
type Props = {
  order: string[];
  live: string[];
  info: Describe;
  scores: Map<string, number>;
  update: FitUpdate | null;
  logs: { id: number; text: string }[];
  elapsed: number;
  running: boolean;
  complete: boolean;
  error: string;
  /** The tests the search can use for this lineup. */
  searchable: { id: string; name: string }[];
  mix: MixRow[];
  focusName: string;
  resultUrl: string;
  publishMode: PublishMode;
  publish: () => void;
  copy: () => void;
  copied: boolean;
  copyFailed: boolean;
  edit: () => void;
  retry: () => void;
  openDialog: (kind: "quality") => void;
};

function ResultNotes({ update, info }: { update: FitUpdate; info: Describe }) {
  return (
    <>
      <p className="fit-disclosure">
        {update.exactMatch
          ? "Every model matches your requested order."
          : "Approximate fit. Some models differ from your requested order."}{" "}
        {update.estimatedShare > 0 && `${Math.round(update.estimatedShare * 100)}% of weighted evidence is estimated.`}
      </p>
      {update.mismatches.length > 0 && (
        <details className="fit-details">
          <summary>See the disagreements</summary>
          <ul>
            {update.mismatches.map((pair, i) => (
              <li key={i}>
                You placed <strong>{info(pair.above).name}</strong> above <strong>{info(pair.below).name}</strong>.
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="fit-details">
        <summary>How this fit was calculated</summary>
        <p>
          Strictness {update.config.strictness ?? 20}/100.{" "}
          {update.config.effortMatching === "strict"
            ? "Exact reasoning efforts only."
            : "Calibrated reasoning-effort estimates allowed."}{" "}
          {update.config.estimateMissing
            ? "Peer estimates may fill remaining gaps."
            : "Remaining gaps are left out and available weights are renormalized."}{" "}
          Calibrated benchmark fallbacks are allowed below maximum strictness. Only the relative order of your selected
          models is optimized. An unselected model appearing between them adds no penalty. Displayed positions are
          within your lineup. Your reversals and the placements of added models take priority, starting at the top.
          Remaining comparisons favor higher ranks. A comparison checks whether one selected model ranks above another;
          it is not an extra model. Unselected models cannot compensate for a mistake in that lineup. Best effort per
          model. The search starts from benchmark mixes precomputed for your focus and favors tests with more coverage,
          fresher releases, more headroom, and more objective grading. The displayed fit is rank-weighted: mistakes near
          the top of your lineup cost the most, thin margins and extra benchmarks cost a little. Candidates are screened
          against a surrogate, then checked with the builder’s scoring engine under a time budget (about 5 seconds,
          longer on a slower device, 25 seconds at most). This is a best fit found, not a guarantee of the global
          minimum.
        </p>
      </details>
    </>
  );
}

export function FitStage({
  order,
  live,
  info,
  scores,
  update,
  logs,
  elapsed,
  running,
  complete,
  error,
  searchable,
  mix,
  focusName,
  resultUrl,
  publishMode,
  publish,
  copy,
  copied,
  copyFailed,
  edit,
  retry,
  openDialog,
}: Props) {
  const editButton = (className: string) => (
    <button type="button" className={className} onClick={edit}>
      {running ? "Stop & reorder" : "Change my order"}
    </button>
  );
  const onward =
    publishMode === "account" ? (
      <button type="button" className="primary-action" onClick={publish}>
        Publish &amp; explore <Arrow />
      </button>
    ) : (
      <Link className="primary-action" href={resultUrl as "/builder"} transitionTypes={["nav-forward"]}>
        Explore your index <Arrow />
      </Link>
    );
  return (
    <main className="ob-fit" data-complete={complete || undefined}>
      <div className="ob-head">
        <StepLine at={2} />
        <h1>
          {complete ? (
            update?.exactMatch ? (
              <>
                Your priors, <em>in numbers.</em>
              </>
            ) : (
              <>
                The closest <em>we found.</em>
              </>
            )
          ) : (
            <>
              Putting your priors
              <br className="mobile-break" /> <em>to the test.</em>
            </>
          )}
        </h1>
        <p>
          {complete
            ? update?.exactMatch
              ? "A compact benchmark mix that matches your full order."
              : "Your closest benchmark mix. You can inspect the remaining disagreements below."
            : "Trying the benchmarks. Adjusting the weights. Keeping only what helps."}
        </p>
      </div>
      <div className="ob-fit-grid">
        <section className="ob-slope" aria-label="Fitted model ranking">
          <div className="ob-slope-head">
            <span>Your order</span>
            <span />
            <span>Best fit · your selected models</span>
          </div>
          <Slope order={order} live={live} info={info} scores={scores} ranked={!!update} />
          <div className="ob-slope-foot">
            <span>Relative order within your lineup.</span>
            {editButton("text-control")}
          </div>
        </section>
        <aside className="ob-side">
          <SearchMonitor
            update={update}
            wanted={order}
            logs={logs}
            elapsed={elapsed}
            running={running}
            complete={complete}
            error={!!error}
            benchmarks={searchable}
          />
          <section className="ob-mix">
            <div className="ob-mix-head">
              <h2>
                {complete
                  ? `${focusName} fit · ${update?.benchmarkCount ?? 0} benchmarks`
                  : update
                    ? phaseNames[update.phase]
                    : "Reading the evidence"}
              </h2>
              <span aria-hidden="true">{complete ? (update?.exactMatch ? "✓" : "≈") : "⋯"}</span>
            </div>
            {mix.length ? (
              <>
                <div className="ob-mixbar" aria-hidden="true">
                  {mix.map((m, i) => (
                    <i key={m.id} style={{ flexGrow: m.share, "--k": i } as CSSProperties} />
                  ))}
                </div>
                <ul>
                  {mix.map((m, i) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => openDialog("quality")} title={m.reason}>
                        <i style={{ "--k": i } as CSSProperties} />
                        <span>
                          {m.preferred && (
                            <span className="preferred-star" aria-label="Preferred benchmark">
                              ✳
                            </span>
                          )}
                          {m.name}
                        </span>
                        <span className="num">{(m.share * 100).toFixed(1)}%</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="ob-mix-empty">
                Checking coverage across your models<span className="cursor">_</span>
              </p>
            )}
            {update && (
              <div className="ob-mix-quality">
                <button type="button" className="text-control" onClick={() => openDialog("quality")}>
                  Evidence quality <span className="num">{Math.round(update.quality)}/100</span>
                </button>
                <span>✳ Your preferred benchmarks</span>
              </div>
            )}
          </section>
          {error && (
            <div className="ob-error" role="alert">
              <p>{error}</p>
              <button type="button" className="ob-ghost" onClick={retry}>
                Try again <Arrow />
              </button>
            </div>
          )}
          {complete && update && (
            <div className="ob-result">
              {onward}
              <div className="ob-result-links">
                {publishMode === "account" && (
                  <Link className="text-control" href={resultUrl as "/builder"} transitionTypes={["nav-forward"]}>
                    Explore privately <Arrow />
                  </Link>
                )}
                {publishMode === "guest" && (
                  <button type="button" className="text-control" onClick={publish}>
                    Share or publish
                  </button>
                )}
                <button type="button" className="text-control ob-copy" onClick={copy}>
                  {copied ? "Link copied ✓" : "Copy index link"}
                </button>
              </div>
              {copyFailed && (
                <p role="alert" className="cap">
                  Couldn&apos;t copy. Open the index, then copy its address.
                </p>
              )}
              <div className="ob-result-notes">
                <ResultNotes update={update} info={info} />
              </div>
            </div>
          )}
        </aside>
      </div>
      <Foot onEvidence={() => openDialog("quality")} />
      {/* Phones keep the way on at the bottom of the window. */}
      <div className="ob-dock">{complete ? onward : editButton("ob-ghost")}</div>
    </main>
  );
}
