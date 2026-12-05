"use client";
/** `/compare` before there are two rankings: yours and the starting points as cards with their top five, any other one from the picker. */
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Snapshot } from "@/data/types";
import { formatRef } from "@/lib/compare-ref";
import { LabLogo } from "../LabLogo";
import { markColor, useChartPalette } from "../chart/echarts";
import { rankSide, type Choice } from "./choice";
import { SidePicker, type Sources } from "./SidePicker";
import "../stage.css";
import "./compare.css";

const SHOWN = 5;
const key = (c: Choice) => formatRef(c.ref);

export function CompareStart({ snapshot, first, mine, sources, labs, onPick }: { snapshot: Snapshot; /** The side the address already names, or the visitor's own. */ first?: Choice; mine?: Choice; sources: Sources; labs: Map<string, string>; onPick: (a: Choice, b: Choice) => void }) {
  const [added, setAdded] = useState<Choice[]>([]);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const cards = useMemo(() => [...new Map([first, mine, ...sources.presets, ...added].filter((c): c is Choice => !!c).map((c) => [key(c), c])).values()], [first, mine, sources.presets, added]);
  // Until the visitor chooses, the side the page opened with is taken.
  const picked = chosen ?? (first ? [key(first)] : mine ? [key(mine)] : []);
  const toggle = (id: string) => setChosen(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id].slice(-2));
  const both = picked.map((id) => cards.find((c) => key(c) === id)).filter((c): c is Choice => !!c);
  const names = new Map(snapshot.models.map((m) => [m.id, m.name])), pal = useChartPalette(), labName = new Map(snapshot.labs.map((l) => [l.id, l.name]));
  const tops = useMemo(() => new Map(cards.map((c) => {
    const seen = new Set<string>();
    return [key(c), rankSide(snapshot, c).result.ranked.filter((r) => !seen.has(r.model.id) && !!seen.add(r.model.id)).slice(0, SHOWN)];
  })), [snapshot, cards]);
  return <div className="cmp-start">
    <ul className="cmp-cards">{cards.map((c) => <li key={key(c)}><button type="button" aria-pressed={picked.includes(key(c))} onClick={() => toggle(key(c))}>
      <h2>{c.title}</h2><small>{c.mine ? `Your ranking · ${c.sub}` : c.handle ? `@${c.handle} · ${c.sub}` : c.sub}</small>
      <ol>{tops.get(key(c))!.map((r, i) => <li key={r.model.id}><i>{i + 1}</i><LabLogo lab={r.model.labId} name={labName.get(r.model.labId) ?? r.model.labId} color={markColor(labs.get(r.model.labId), pal, r.model.labId)} size={16} /><span>{names.get(r.model.id)}</span><b>{r.score.toFixed(1)}</b></li>)}</ol>
    </button></li>)}</ul>
    <div className="cmp-other"><SidePicker tone="b" label="Another ranking" value={undefined} sources={sources} onPick={(c) => { setAdded((l) => [...l, c]); setChosen([...picked.filter((x) => x !== key(c)), key(c)].slice(-2)); }} /></div>
    <button type="button" className="stg-primary" disabled={both.length < 2} onClick={() => onPick(both[0], both[1])}>{both.length < 2 ? `Choose ${2 - both.length} more` : "Compare"}</button>
    {!mine && <p className="stg-note"><Link href="/rank">Rank models · 1 min</Link> to compare your own.</p>}
  </div>;
}
