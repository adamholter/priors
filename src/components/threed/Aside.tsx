"use client";
/** The answers beside a stage: who is good on all three, who else is on the frontier, and the card in the bottom right corner. */
import { useState, type ReactNode } from "react";
import { ModelRow } from "./ModelCard";
import { ACROSS, DEPTH, UP, byUp, type Datum, type Field } from "@/lib/three-d";

/** `chosen`: the models a view draws (the radar's), shown pressed; without it the selected model is. */
export function Aside({
  field,
  selected,
  chosen,
  onPick,
  onHover,
  card,
  legend,
}: {
  field: Field;
  selected: string | null;
  chosen?: string[];
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
  card?: ReactNode;
  legend?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const zone = field.points.filter((p) => p.inZone).sort(byUp);
  const rest = field.points.filter((p) => p.frontier && !p.inZone).sort(byUp);
  const shown = all ? rest : rest.slice(0, 7);
  const row = (p: Datum) => (
    <li key={p.id}>
      <ModelRow
        field={field}
        p={p}
        on={chosen ? chosen.includes(p.id) : selected === p.id}
        onClick={() => onPick(p.id)}
        onHover={onHover}
      />
    </li>
  );
  return (
    <aside className="t3d-aside">
      <div className="t3d-key num" aria-hidden="true">
        {[UP, ACROSS, DEPTH].map((i) => (
          <span key={i}>{field.measures[i].short}</span>
        ))}
      </div>
      <section>
        <h2>
          <i className="t3d-zonekey" aria-hidden="true" />
          Good on all three
        </h2>
        {zone.length ? <ul>{zone.map(row)}</ul> : <p>No model beats the median on all three.</p>}
      </section>
      {rest.length > 0 && (
        <section>
          <h2>Also on the frontier</h2>
          <ul>{shown.map(row)}</ul>
          {rest.length > shown.length && (
            <button type="button" className="t3d-more" onClick={() => setAll(true)}>
              Show all {rest.length}
            </button>
          )}
        </section>
      )}
      {legend}
      {card}
    </aside>
  );
}
