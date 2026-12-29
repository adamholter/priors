"use client";
/** The review list: the sprint cannot ask every matchup, so the ranking is confirmed, reordered or extended here before the search. */
import { useRef, useState, type CSSProperties } from "react";
import { IconArrowDown, IconArrowUp, IconGripVertical } from "@tabler/icons-react";
import type { BracketStep } from "./bracket";
import { FOCUSES, type FocusId } from "./focus";
import { Arrow, Foot, Mark, StepLine, labStyle, type Describe } from "./parts";
import { useListDrag, useRowHeight, useSeenOrder } from "./list-hooks";

type Props = {
  order: string[];
  info: Describe;
  /** The finished sprint behind the list; null for a visitor who only has a saved order. */
  bracket: BracketStep | null;
  /** Whether more calls can be added to the sprint, or the matchups start over. */
  adaptive: boolean;
  focus: FocusId;
  setFocus: (f: FocusId) => void;
  move: (id: string, to: number) => void;
  reordered: () => void;
  cancelled: () => void;
  find: () => void;
  compareMore: () => void;
  openPairwise: () => void;
  backToMatchups: () => void;
  openDialog: (kind: "models" | "quality") => void;
};

export function Review({
  order,
  info,
  bracket,
  adaptive,
  focus,
  setFocus,
  move,
  reordered,
  cancelled,
  find,
  compareMore,
  openPairwise,
  backToMatchups,
  openDialog,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const ids = useSeenOrder(order);
  const row = useRowHeight(list, ".ob-row-name", 54, 16, [...order].sort().join());
  const { drag, down, nudge, keys } = useListDrag(list, { order, row, move, reordered, cancelled });
  const [selected, setSelected] = useState<string | null>(null);
  const per = Math.ceil(order.length / 2);
  return (
    <main className="ob-review">
      <div className="ob-head">
        <StepLine at={1} />
        <h1>
          {bracket ? (
            <>
              Does this look <em>right?</em>
            </>
          ) : (
            <>
              What are your <em>priors?</em>
            </>
          )}
        </h1>
        <p>
          {bracket
            ? `${bracket.asked ? `Built from your ${bracket.asked} ${bracket.asked === 1 ? "call" : "calls"} and today's benchmarks.` : "Built from today's benchmarks."} Not every matchup came up, so check it before the search starts.`
            : "You have a sense of which models are better. Put them in order."}
        </p>
      </div>
      <div className="ob-tools">
        <div className="ob-focus">
          <span className="ob-focus-label">Focus</span>
          <div role="radiogroup" aria-label="Benchmark focus">
            {FOCUSES.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={focus === f.id}
                title={f.blurb}
                onClick={() => setFocus(f.id)}
              >
                {f.name}
              </button>
            ))}
          </div>
        </div>
        {!bracket && (
          <button
            type="button"
            className="ob-ghost ob-pairs"
            onClick={openPairwise}
            aria-label="Rank in pairs, compare the models in pairs"
          >
            Rank in pairs <Arrow />
          </button>
        )}
      </div>
      {/* The stylesheet places each row from these, in one column or two, so the page is right before any script measures it. */}
      <div
        className="ob-list"
        ref={list}
        role="list"
        aria-label="Model ranking"
        style={{ "--row": `${row}px`, "--n": order.length, "--per": per } as CSSProperties}
      >
        {ids.map((id) => {
          const i = order.indexOf(id),
            m = info(id),
            picked = drag?.id === id;
          return (
            <div
              key={id}
              role="listitem"
              aria-posinset={i + 1}
              aria-setsize={order.length}
              data-model={id}
              className={`ob-row${picked ? " picked" : ""}${selected === id ? " selected" : ""}`}
              style={labStyle(m, {
                "--i": i,
                "--col": Math.floor(i / per),
                "--r": i % per,
                ...(picked ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : {}),
              } as CSSProperties)}
              onPointerDown={(e) => down(e, id)}
            >
              <button
                type="button"
                className="ob-grab"
                aria-label={`Move ${m.name}, rank ${i + 1}`}
                aria-describedby="ob-drag-help"
                onKeyDown={(e) => keys(e, id)}
                onClick={() => setSelected((s) => (s === id ? null : id))}
              >
                <span className="ob-rank">{i + 1}</span>
                <Mark m={m} size={24} />
                <span className="ob-row-name">{m.name}</span>
                <span className="ob-row-lab">{m.labName}</span>
              </button>
              <span className="ob-nudge" data-nodrag="">
                <button type="button" aria-label={`Move ${m.name} up`} disabled={i === 0} onClick={() => nudge(id, -1)}>
                  <IconArrowUp size={17} stroke={1.6} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${m.name} down`}
                  disabled={i === order.length - 1}
                  onClick={() => nudge(id, 1)}
                >
                  <IconArrowDown size={17} stroke={1.6} aria-hidden="true" />
                </button>
              </span>
              <span className="grip" aria-hidden="true">
                <IconGripVertical size={18} stroke={1.5} />
              </span>
            </div>
          );
        })}
      </div>
      <div className="ob-bar">
        <span className="ob-bar-note num">{order.length} models · up to 12 benchmarks</span>
        {bracket &&
          (adaptive ? (
            <button type="button" className="ob-ghost" onClick={compareMore}>
              Compare more pairs <Arrow />
            </button>
          ) : (
            <button type="button" className="ob-ghost" onClick={openPairwise}>
              Start the matchups over <Arrow />
            </button>
          ))}
        <button type="button" className="primary-action ob-find" onClick={find} disabled={order.length < 3}>
          {bracket ? "Looks right, find my index" : "Find my index"} <Arrow />
        </button>
      </div>
      <div className="ob-after">
        <section className="ob-notes">
          {bracket ? (
            <p>
              <strong>Something off?</strong> Or drag a model in the list.
            </p>
          ) : (
            <h2>Intuition first. Evidence next.</h2>
          )}
          <p>Your top choices lead the search. Changes you make and models you add get extra priority.</p>
          <p>
            <span className="preferred-star" aria-hidden="true">
              ✳
            </span>
            Your focus biases the search toward high-quality benchmarks in that area. Newer, less saturated, more
            objective tests get more weight when choosing between similar fits.
          </p>
          <div className="ob-note-links">
            <button type="button" className="text-control" onClick={() => openDialog("models")}>
              Choose models <span aria-hidden="true">+</span>
            </button>
            <button type="button" className="text-control" onClick={() => openDialog("quality")}>
              See benchmark preferences <Arrow />
            </button>
            {bracket && !adaptive && (
              <button type="button" className="text-control" onClick={backToMatchups}>
                Back to the matchups
              </button>
            )}
          </div>
        </section>
        <div className="ob-after-end">
          <span id="ob-drag-help">Drag a handle, or use the arrows.</span>
          <Foot onEvidence={() => openDialog("quality")} />
        </div>
      </div>
    </main>
  );
}
