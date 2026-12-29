"use client";
import "./plan-resets.css";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { useLabColor } from "@/components/chart/echarts";
import { LabLogo } from "@/components/LabLogo";
import type { ResetDay, ResetEvent, ResetRow, ResetView } from "@/lib/plan-resets-view";

const KIND: Record<ResetEvent["kind"], string> = {
  reset: "Reset",
  banked: "Banked reset",
  both: "Reset and banked reset",
};
/** A `both` day draws as what it is: a reset and a banked one. */
const marksOf = (d: ResetDay) => d.events.flatMap((e) => (e.kind === "both" ? ["reset", "banked"] : [e.kind]));
const dayText = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const who = (e: ResetEvent) =>
  [
    e.scope === "all" ? "all subscribers" : e.scope,
    e.refills && `${e.refills[0].toUpperCase()}${e.refills.slice(1)} only`,
  ]
    .filter(Boolean)
    .join(", ");
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const at = (ago: number) => ({ "--d": ago }) as CSSProperties;
/** How close the pointer must be to a day: a fingertip gets a 44px target. */
const REACH = 22;

/** One lab's days across: a bar on each day it reset limits, with a card for the day under the pointer or the focus. */
function Strip({ row, view, color }: { row: ResetRow; view: ResetView; color: string }) {
  const box = useRef<HTMLDivElement>(null),
    [open, setOpen] = useState<{ ago: number; pinned: boolean } | null>(null);
  const near = (x: number) => {
    let best: number | null = null,
      d0 = REACH;
    for (const el of box.current?.querySelectorAll<HTMLElement>("[data-ago]") ?? []) {
      const r = el.getBoundingClientRect(),
        d = Math.abs(r.left + r.width / 2 - x);
      if (r.width && d < d0) {
        best = Number(el.dataset.ago);
        d0 = d;
      }
    }
    return best;
  };
  const inCard = (t: EventTarget) => t instanceof Element && !!t.closest(".prs-card");
  const pinned = !!open?.pinned;
  useEffect(() => {
    if (!pinned) return;
    const away = (e: Event) => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [pinned]);
  return (
    <div
      ref={box}
      className="prs-strip"
      style={{ color }}
      onPointerMove={(e) => {
        if (e.pointerType === "touch" || pinned || inCard(e.target)) return;
        const ago = near(e.clientX);
        setOpen(ago == null ? null : { ago, pinned: false });
      }}
      onPointerLeave={() => setOpen((o) => (o?.pinned ? o : null))}
      onClick={(e) => {
        if (inCard(e.target)) return;
        const ago = near(e.clientX);
        setOpen(ago == null ? null : { ago, pinned: true });
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(null);
      }}
    >
      <i className="prs-line" />
      {row.promos.map((p) => (
        <i key={p.from} className="prs-promo" style={{ "--d": p.from, "--to": p.to } as CSSProperties} />
      ))}
      {view.weeks.map((w) => (
        <i key={w} className="prs-week" style={at(w)} data-old={w >= view.short || undefined} />
      ))}
      {row.days.map((d) => (
        <Fragment key={d.ago}>
          <button
            type="button"
            className="prs-day"
            data-ago={d.ago}
            data-old={d.ago >= view.short || undefined}
            style={at(d.ago)}
            aria-expanded={open?.ago === d.ago}
            aria-label={`${dayText(d.date)}: ${d.events.map((e) => [KIND[e.kind], who(e)].filter(Boolean).join(", ")).join("; ")}`}
            onFocus={() => setOpen((o) => (o?.pinned ? o : { ago: d.ago, pinned: false }))}
            onClick={(e) => {
              e.stopPropagation();
              setOpen({ ago: d.ago, pinned: true });
            }}
          >
            {marksOf(d).map((k, i) => (
              <i key={i} className="prs-m" data-kind={k} />
            ))}
          </button>
          {open?.ago === d.ago && (
            <span className="prs-card shadow-lg" style={at(d.ago)}>
              <span className="text-[12.5px]">{dayText(d.date)}</span>
              {d.events.map((e, i) => (
                <span key={i} className="flex flex-wrap items-baseline gap-x-2 text-[12.5px]">
                  <span>{KIND[e.kind]}</span>
                  <span className="cap">{who(e)}</span>
                </span>
              ))}
              {row.promos
                .filter((p) => d.ago <= p.from && d.ago >= p.to)
                .map((p) => (
                  <span key={p.from} className="text-[12.5px]">
                    {p.text}
                  </span>
                ))}
              {[...new Set(d.events.flatMap((e) => e.url ?? (row.url || [])))].map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="justify-self-start text-[12px] text-indigo hover:underline"
                >
                  {host(url)}
                </a>
              ))}
            </span>
          )}
        </Fragment>
      ))}
    </div>
  );
}

/**
 * The days each lab reset its plan limits, one row per lab, today at the right: under the plan list, closed until asked for.
 * The strips are drawn only once it is open.
 */
export function PlanResets({ view, labColors }: { view: ResetView; labColors: Record<string, string | undefined> }) {
  const color = useLabColor(),
    [open, setOpen] = useState(false),
    box = useRef<HTMLDetailsElement>(null);
  // A link to #resets (the header search's "Limit resets") opens the section and brings it into view: on arrival, on a hash change,
  // and on a client navigation from another address of this page, which changes the query but sends no hashchange.
  const params = useSearchParams();
  useEffect(() => {
    const show = () => {
      if (location.hash !== "#resets" || !box.current) return;
      box.current.open = true;
      box.current.scrollIntoView({ block: "start" });
    };
    show();
    addEventListener("hashchange", show);
    return () => removeEventListener("hashchange", show);
  }, [params]);
  if (!view.rows.length) return null;
  return (
    <details
      ref={box}
      id="resets"
      className="prs scroll-mt-20"
      style={{ "--n-wide": view.span, "--n-short": view.short } as CSSProperties}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="disclosure">
        <h2 className="text-[22px]">Limit resets</h2>
        <span className="cap ml-1 max-sm:hidden">{`Days each lab refilled its subscribers' limits early, last ${view.span} days`}</span>
      </summary>
      {open && (
        <>
          <p className="cap flex items-center gap-4 mb-2">
            <span className="flex items-center gap-1.5">
              <i className="prs-m" data-kind="reset" />
              reset
            </span>
            <span className="flex items-center gap-1.5">
              <i className="prs-m" data-kind="banked" />
              banked, used any time
            </span>
            {view.rows.some((r) => r.promos.length) && (
              <span className="flex items-center gap-1.5">
                <i className="prs-promo" />
                extra usage
              </span>
            )}
          </p>
          <div className="prs-row prs-head border-b hairline pb-1" aria-hidden="true">
            <span />
            <div className="prs-axis">
              {view.months.map((m) => (
                <span key={m.ago} className="cap" style={at(m.ago)} data-old={m.ago >= view.short || undefined}>
                  {m.name}
                </span>
              ))}
            </div>
            <span />
          </div>
          {view.rows.map((r) => (
            <div
              key={r.lab}
              className="prs-row border-b hairline"
              data-lab={r.lab}
              data-old={r.recent === 0 || undefined}
            >
              <span className="prs-name min-w-0 flex items-center gap-2 text-[14px]">
                <LabLogo lab={r.lab} name={r.name} color={labColors[r.lab]} size={20} />
                <span className="shrink-0">{r.name}</span>
                <span className="cap truncate" title={r.plan}>
                  {r.plan}
                </span>
              </span>
              <Strip row={r} view={view} color={color(r.lab, labColors[r.lab])} />
              <span className="num text-[13px] text-right">
                <span className="prs-wide">{r.count}</span>
                <span className="prs-short">{r.recent}</span>
              </span>
            </div>
          ))}
        </>
      )}
    </details>
  );
}
