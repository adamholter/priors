"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { IconArrowsLeftRight, IconChevronDown } from "@tabler/icons-react";
import {
  alike,
  absentText,
  benchWin,
  edgeOf,
  fmtBench,
  groupsOf,
  metricsOf,
  winner,
  winsOf,
  type SideKey,
  type VersusGroup,
  type Win,
} from "@/lib/versus";
import type { CompareSide, ModelCompareView } from "@/lib/model-view";
import { LabLogo } from "../LabLogo";
import { useChartPalette } from "../chart/palette-context";
import { markColor } from "../chart/theme-tokens";
import { ChooserDialog } from "./CompareChooser";
import { VersusChart } from "./VersusChart";
import "./versus.css";

export interface Pair {
  a: CompareSide;
  b: CompareSide;
  colorA: string;
  colorB: string;
  sameLab: boolean;
}
const compareHref = (a: string, b: string) =>
  `/models/${encodeURIComponent(a)}/compare?with=${encodeURIComponent(b)}` as "/";
const SIDES = ["a", "b"] as const;

export const SideLogo = ({ s, size }: { s: CompareSide; size: number }) => (
  <LabLogo lab={s.lab?.id ?? "other"} name={s.lab?.name ?? s.name} color={s.lab?.color} size={size} />
);

/** Two models as a face-off: the page splits down the middle in their labs' colors, the frontier chart sits across the seam, and every number is a pair of bars growing out from it. */
export function Versus({ view, a, b }: { view: ModelCompareView; a: CompareSide; b: CompareSide }) {
  const pal = useChartPalette(),
    router = useRouter(),
    [choosing, setChoosing] = useState<SideKey | null>(null),
    [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const sameLab = !!a.lab && a.lab.id === b.lab?.id,
    color = (s: CompareSide) => markColor(s.lab?.color ?? view.labColors[s.lab?.id ?? ""], pal, s.lab?.id ?? "");
  // Two blues, say, would melt into one page: the second side turns gray, as it does for two models of one lab.
  const colorA = color(a),
    near = sameLab || alike(colorA, color(b)),
    pair: Pair = { a, b, sameLab, colorA, colorB: near ? pal.ink2 : color(b) };
  const groups = groupsOf(view),
    wins = winsOf(view.benches),
    most = Math.max(wins.a, wins.b, 1);
  const go = (x: string, y: string) => {
    setChoosing(null);
    router.push(compareHref(x, y));
  };
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  return (
    <div
      className="vs-split"
      style={{ "--ca": pair.colorA, "--cb": pair.colorB, "--tb": near ? "3%" : "9%" } as CSSProperties}
    >
      <div className="vs-in">
        <header className="vs-faces">
          <h1 className="sr-only">
            {a.name} vs {b.name}
          </h1>
          {SIDES.map((k) => (
            <Face key={k} s={pair[k]} side={k} onClick={() => setChoosing(k)} />
          ))}
          <Link href={compareHref(b.id, a.id)} aria-label="Swap models" title="Swap models" className="vs-swap">
            <IconArrowsLeftRight size={17} aria-hidden="true" />
          </Link>
        </header>
        <VersusChart view={view} pair={pair} />
        <section className="vs-lines" aria-label={view.mixName}>
          {metricsOf(view)
            .filter((m) => m.of(a) != null || m.of(b) != null)
            .map((m) => {
              const x = m.of(a),
                y = m.of(b),
                max = Math.max(x ?? 0, y ?? 0) || 1;
              return (
                <Mirror
                  key={m.id}
                  className="vs-big"
                  a={x == null ? undefined : m.fmt(x)}
                  b={y == null ? undefined : m.fmt(y)}
                  fa={(x ?? 0) / max}
                  fb={(y ?? 0) / max}
                  win={winner(x, y, m.better)}
                  edge={edgeOf(m, x, y)}
                  label={m.label}
                  absent={absentText(m)}
                />
              );
            })}
          {view.benches.length > 0 && (
            <Mirror
              className="vs-big"
              a={`${wins.a}`}
              b={`${wins.b}`}
              fa={wins.a / most}
              fb={wins.b / most}
              win={winner(wins.a, wins.b, "higher")}
              label="Benchmarks won"
            />
          )}
          {view.costFallback && (
            <p className="cap">
              Cost per task from Artificial Analysis for both: T3 Code has no cost for{" "}
              {view.costFallback.missing.join(" or ")} yet.
            </p>
          )}
        </section>
        {groups.length > 0 && (
          <section className="vs-lines">
            <h2>By category</h2>
            <p className="cap">
              Average share of models beaten on the benchmarks both took. The small count is benchmarks won. A benchmark
              can count in several categories.
            </p>
            {groups.map((g) => (
              <Category key={g.id} g={g} open={open.has(g.id)} toggle={() => toggle(g.id)} />
            ))}
          </section>
        )}
        {!view.benches.length && <p className="cap">No current benchmark measured both models.</p>}
      </div>
      {choosing && (
        <ChooserDialog
          title={`Replace ${pair[choosing].name}`}
          options={view.options.filter((o) => o.id !== a.id && o.id !== b.id)}
          kept={choosing === "a" ? b : a}
          labColors={view.labColors}
          costBasis={view.costBasis}
          onClose={() => setChoosing(null)}
          onPick={(id) => (choosing === "a" ? go(id, b.id) : go(a.id, id))}
        />
      )}
    </div>
  );
}

/** One model's half of the header: its name is the picker, and its place opens its page. */
function Face({ s, side, onClick }: { s: CompareSide; side: SideKey; onClick: () => void }) {
  const words = s.name.split(" "),
    last = words.pop();
  return (
    <div className={`vs-face vs-face-${side}`}>
      <SideLogo s={s} size={52} />
      <span>
        <button type="button" className="vs-name" aria-label={`Change ${s.name}`} onClick={onClick}>
          {words.map((x) => `${x} `)}
          <span>
            {last}
            <IconChevronDown size={18} aria-hidden="true" />
          </span>
        </button>
        <Link
          className="cap vs-standing"
          href={`/models/${encodeURIComponent(s.id)}` as "/"}
          prefetch={false}
          aria-label={`${s.name}, ${s.rank ? `#${s.rank}` : "not ranked"}`}
        >
          {s.rank ? `#${s.rank}${s.effort && s.effort !== "default" ? `, ${s.effort}` : ""}` : "not ranked"}
        </Link>
      </span>
    </div>
  );
}

/** One mirrored line: both bars grow out from the seam, the better one solid, with its lead beside its number. */
function Mirror({
  a,
  b,
  fa,
  fb,
  win,
  edge,
  label,
  absent = "not measured",
  className = "",
}: {
  a?: string;
  b?: string;
  fa: number;
  fb: number;
  win: Win;
  edge?: string;
  label: ReactNode;
  absent?: string;
  className?: string;
}) {
  const half = (side: SideKey, text: string | undefined, f: number) => (
    <span
      className={`vs-half vs-half-${side}`}
      data-win={win === side || undefined}
      data-tie={win == null || undefined}
    >
      {text == null ? (
        <em>{absent}</em>
      ) : (
        <>
          <i style={{ "--f": Math.max(0, Math.min(1, f)) } as CSSProperties} aria-hidden="true" />
          <span>
            <b className="num">{text}</b>
            {win === side && edge && <small>{edge}</small>}
          </span>
        </>
      )}
    </span>
  );
  return (
    <div className={`vs-mirror ${className}`}>
      {half("a", a, fa)}
      <span className="vs-seam">{label}</span>
      {half("b", b, fb)}
    </div>
  );
}

/** A category's line, opening to the benchmarks both models took. */
function Category({ g, open, toggle }: { g: VersusGroup; open: boolean; toggle: () => void }) {
  const scored = g.a != null && g.b != null,
    most = Math.max(g.wins.a, g.wins.b, 1);
  return (
    <div>
      <Mirror
        a={scored ? g.a!.toFixed(0) : `${g.wins.a} won`}
        b={scored ? g.b!.toFixed(0) : `${g.wins.b} won`}
        fa={scored ? g.a! / 100 : g.wins.a / most}
        fb={scored ? g.b! / 100 : g.wins.b / most}
        win={scored ? winner(g.a, g.b, "higher") : winner(g.wins.a, g.wins.b, "higher")}
        label={
          g.benches.length ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${g.name}: benchmarks won ${g.wins.a} to ${g.wins.b}`}
              onClick={toggle}
            >
              <span>{g.name}</span>
              <small className="num">
                {g.wins.a} to {g.wins.b}
              </small>
              <IconChevronDown size={14} aria-hidden="true" />
            </button>
          ) : (
            <span>{g.name}</span>
          )
        }
      />
      {open && (
        <div className="vs-benches">
          {g.benches.map((x) => (
            <Mirror
              key={x.id}
              className="vs-small"
              a={fmtBench(x, x.a)}
              b={fmtBench(x, x.b)}
              fa={x.aPlace}
              fb={x.bPlace}
              win={benchWin(x)}
              label={
                <Link href={`/benchmarks/${encodeURIComponent(x.id)}` as "/"} prefetch={false}>
                  {x.name}
                </Link>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
