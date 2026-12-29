"use client";
/** One model's three numbers, each with a strip from worst to best showing where every other model sits. */
import Link from "next/link";
import { LabLogo } from "@/components/LabLogo";
import { ICONS } from "./icons";
import {
  ACROSS,
  DEPTH,
  UP,
  bestWithin,
  brief,
  dominatorOf,
  ordinal,
  rankOn,
  READ,
  type Datum,
  type Field,
} from "@/lib/three-d";

export function ModelCard({
  field,
  p,
  onClose,
  onPick,
  className = "",
}: {
  field: Field;
  p: Datum;
  onClose?: () => void;
  onPick?: (id: string) => void;
  className?: string;
}) {
  const beaten = p.frontier ? undefined : dominatorOf(field, p);
  return (
    <section className={`t3d-card ${className}`} aria-label={p.name}>
      <header>
        <LabLogo lab={p.labId} name={p.labName} color={p.r.model.labId ? p.color : undefined} size={22} />
        <h2>{p.name}</h2>
        {onClose && (
          <button type="button" className="t3d-x" aria-label="Close" onClick={onClose}>
            {ICONS.close}
          </button>
        )}
      </header>
      <dl>
        {READ.map((i) => (
          <div key={i} className="t3d-metric">
            <dt>
              <span className="t3d-long">{field.measures[i].label}</span>
              <span className="t3d-short">{field.measures[i].short}</span>
            </dt>
            <dd className="num">{field.measures[i].format(p.raw[i])}</dd>
            <div
              className="t3d-strip"
              role="img"
              aria-label={`${ordinal(rankOn(field, p, i))} best of ${field.points.length}`}
            >
              {field.points.map((q) => (
                <i key={q.id} style={{ left: `${q.good[i] * 100}%` }} />
              ))}
              <s style={{ left: `${field.median[i] * 100}%` }} />
              <b style={{ left: `${p.good[i] * 100}%`, background: p.color }} />
            </div>
            <span className="num t3d-rankno">{ordinal(rankOn(field, p, i))}</span>
          </div>
        ))}
      </dl>
      <p>
        {beaten ? (
          <>
            Beaten on all three by{" "}
            {onPick ? (
              <button type="button" className="t3d-inline" onClick={() => onPick(beaten.id)}>
                {beaten.name}
              </button>
            ) : (
              beaten.name
            )}
            .
          </>
        ) : p.inZone ? (
          "Better than the median on all three, and nothing beats it on all three."
        ) : (
          "Nothing beats it on all three."
        )}
      </p>
      <Link href={`/models/${p.modelId}` as "/models/x"} className="t3d-link">
        Model page {ICONS.arrow}
      </Link>
    </section>
  );
}

/** A compact row for lists beside a stage: logo, name, then the three values. */
export function ModelRow({
  field,
  p,
  on,
  onClick,
  onHover,
}: {
  field: Field;
  p: Datum;
  on?: boolean;
  onClick: () => void;
  onHover?: (id: string | null) => void;
}) {
  return (
    <button
      type="button"
      className="t3d-row"
      aria-pressed={on}
      onClick={onClick}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onHover?.(p.id);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") onHover?.(null);
      }}
    >
      <LabLogo lab={p.labId} name={p.labName} color={p.color} size={18} />
      <span className="t3d-row-name">{p.name}</span>
      <span className="t3d-row-values num">
        {READ.map((i) => (
          <span key={i}>{brief(field.measures[i], p.raw[i])}</span>
        ))}
      </span>
    </button>
  );
}

/** What a budget on the two floor measures buys: the best model that fits inside it. `a` and `c` run from 0 at the better end. */
export function BudgetCard({
  field,
  a,
  c,
  onClose,
  onPick,
  className = "",
}: {
  field: Field;
  a: number;
  c: number;
  onClose?: () => void;
  onPick: (id: string) => void;
  className?: string;
}) {
  const p = bestWithin(field, a, c);
  const limit = (i: 0 | 2, b: number) => {
    const m = field.measures[i];
    return `${m.better === "lower" ? "up to" : "at least"} ${m.format(field.scales[i].value(1 - b))}`;
  };
  return (
    <section className={`t3d-card ${className}`} aria-live="polite">
      <header>
        <h2>Best in this budget</h2>
        {onClose && (
          <button type="button" className="t3d-x" aria-label="Close" onClick={onClose}>
            {ICONS.close}
          </button>
        )}
      </header>
      <dl>
        {([ACROSS, DEPTH] as const).map((i) => (
          <div key={i} className="t3d-limit">
            <dt>{field.measures[i].label}</dt>
            <dd className="num">{limit(i, i === ACROSS ? a : c)}</dd>
          </div>
        ))}
      </dl>
      {p ? (
        <button type="button" className="t3d-answer" onClick={() => onPick(p.id)}>
          <LabLogo lab={p.labId} name={p.labName} color={p.color} size={22} />
          <span>{p.name}</span>
          <b className="num">{field.measures[UP].format(p.raw[UP])}</b>
          <small className="num">
            {field.measures[ACROSS].format(p.raw[ACROSS])} · {field.measures[DEPTH].format(p.raw[DEPTH])}
          </small>
        </button>
      ) : (
        <p>No model fits in this budget.</p>
      )}
    </section>
  );
}
