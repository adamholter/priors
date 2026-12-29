import { IconX } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { promoEnd } from "@/data/plan-resets";
import type { Lab } from "@/data/types";
import { chartLabel, modelLabel } from "@/lib/metrics";
import { generationChange, isPlaced, isThinScore } from "@/lib/model-lineage";
import type { ScatterPoint } from "../scatter-option";
import { useScoreAxis } from "../score-axis";
import { StarCardButton } from "../StarMenu";
import type { ChartPalette } from "../theme-tokens";

/** Browser bars (Safari's toolbar, the home indicator) cover the bottom of the screen; keep floating cards above this much of it. */
const BROWSER_BAR = 88;
/**
 * On a phone a chart can be taller than the screen, so a card pinned to the chart's bottom edge lands under the browser's toolbar.
 * Lifts the card (a transform, from its resting place `rest` px above the chart's bottom) until it sits inside the visible viewport,
 * and keeps it there while the page scrolls. Desktop and tall viewports never move it.
 */
function useKeepOnScreen(
  ref: RefObject<HTMLElement | null>,
  rest: number,
  mark?: () => { x: number; y: number } | undefined,
) {
  const markRef = useRef(mark);
  useEffect(() => {
    markRef.current = mark;
  });
  useLayoutEffect(() => {
    const el = ref.current,
      host = el?.parentElement;
    if (!el || !host) return;
    let raf = 0;
    const place = () => {
      raf = 0;
      const h = el.offsetHeight,
        hr = host.getBoundingClientRect(),
        vh = window.visualViewport?.height ?? window.innerHeight;
      const restTop = hr.bottom - rest - h;
      let top = Math.min(restTop, vh - BROWSER_BAR - h);
      top = Math.max(top, Math.min(restTop, Math.max(8, hr.top + 4)));
      // Lifted over the plot, the card must not hide the mark it describes: if it would, sit at the top of the visible plot instead (when that is clear of the mark).
      const m = top < restTop ? markRef.current?.() : undefined;
      if (m) {
        const left = hr.right - 12 - el.offsetWidth,
          hits = (t: number) => hr.left + m.x > left - 16 && hr.top + m.y > t - 16 && hr.top + m.y < t + h + 16;
        const high = Math.max(8, hr.top + 4);
        if (hits(top) && !hits(high) && high + h < restTop) top = high;
      }
      el.style.transform = top < restTop ? `translateY(${Math.round(top - restTop)}px)` : "";
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(place);
    };
    place();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    window.visualViewport?.addEventListener("resize", queue);
    // The page can shift under a placed card without a scroll (a second selection adds a row of names above the chart): place it again.
    const shift = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(queue);
    shift?.observe(document.body);
    shift?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      shift?.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      window.visualViewport?.removeEventListener("resize", queue);
    };
  }, [ref, rest]);
}

/** The selected point's details, pinned to the chart's lower right so it never covers the marks it describes. */
export function PointCard({
  docked,
  history = [],
  previous,
  point,
  labs,
  pal,
  onFrontier,
  format,
  unit,
  extra,
  onClose,
  xLabel,
  mark,
}: {
  /** The same facts as rows for the phone chart's bar, which has its own title and buttons. */ docked?: boolean;
  history?: ScatterPoint[];
  previous?: ScatterPoint;
  mark?: () => { x: number; y: number } | undefined;
  point: ScatterPoint;
  labs: Lab[];
  pal: ChartPalette;
  onFrontier: boolean;
  format: (v: number) => string;
  unit: string;
  extra?: string;
  onClose?: () => void;
  xLabel?: string;
}) {
  const axis = useScoreAxis();
  const r = point.r,
    lab = labs.find((l) => l.id === r.model.labId)?.name ?? r.model.labId;
  const effort =
    r.variant.effort !== "default" && !new RegExp(`\\b${r.variant.effort}\\b`, "i").test(r.model.name)
      ? r.variant.effort
      : undefined;
  const setup = /no fallback|without fallback/i.test(r.variant.sourceModel?.name ?? "") ? "no fallback" : undefined;
  const x = format(point.raw ?? point.x),
    perTask = /\/task$/.test(x),
    value = x.replace(/\/task$/, "");
  const metric =
    perTask || /task$/.test(unit.replace(/\s/g, ""))
      ? "per task"
      : unit || (xLabel ?? "").replace(/\s*\(.*\)|,.*$/, "");
  const speed = r.speed ? Math.round(r.speed) : undefined,
    plan = r.costPlan;
  const api = plan && plan.ratio > 0 && r.costUsd != null ? r.costUsd / plan.ratio : undefined;
  const apiPrice =
    api == null
      ? undefined
      : perTask
        ? format(api).replace(/\/task$/, "")
        : api >= 1
          ? `$${api.toFixed(2)}`
          : `$${api.toPrecision(2)}`;
  const planName = plan?.plan ?? (extra?.includes("API price, no plan data") ? "API price, no plan data" : undefined);
  const change = previous ? generationChange(previous, point) : undefined;
  const card = useRef<HTMLDivElement>(null);
  useKeepOnScreen(card, 48, mark);
  if (docked)
    return (
      <div className="touch-facts">
        <dl>
          {[[axis.format(r.score), "score"], [value, metric], ...(speed ? [[String(speed), "tok/s"]] : [])].map(
            ([big, small]) => (
              <div key={small}>
                <dt>{small}</dt>
                <dd>{big}</dd>
              </div>
            ),
          )}
        </dl>
        {planName && (
          <p>
            {planName}
            {plan?.promo ? `, ${plan.promo.multiple}x usage to ${promoEnd(plan.promo)}` : ""}
            {apiPrice ? ` · ${apiPrice} at API price` : ""}
          </p>
        )}
        {plan?.preliminary ? (
          <p>
            {plan.preliminary.label}. {plan.preliminary.short}
          </p>
        ) : point.users != null ? (
          <p>
            Based on {point.users.toLocaleString("en-US")} T3 Code {point.users === 1 ? "user" : "users"}
          </p>
        ) : r.effortFit ? (
          <p>Estimated from {r.effortFit.pairs} benchmarks</p>
        ) : r.scoreEstimate ? (
          <p>Estimated: the index lacks its evaluations.</p>
        ) : null}
      </div>
    );
  return (
    <div
      ref={card}
      role="status"
      aria-label="Selected model"
      className="absolute right-3 bottom-12 z-10 w-[min(300px,calc(100%-24px))] rounded-[4px] border text-[12px] leading-[1.45] pointer-events-none"
      style={{ background: pal.tipBg, borderColor: pal.tipBorder, color: pal.ink }}
    >
      <div className="px-3 pt-2.5 pb-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="font-semibold">{modelLabel(r)}</span>
            {effort && <span style={{ color: pal.grey }}> {effort}</span>}
            {setup && <span style={{ color: pal.grey }}>, {setup}</span>}
          </div>
          {onClose && <StarCardButton point={point} grey={pal.grey} />}
          {onClose && (
            <button
              type="button"
              aria-label="Close selection"
              className="pointer-events-auto -mr-1 -mt-0.5 p-0.5"
              style={{ color: pal.grey }}
              onClick={onClose}
            >
              <IconX size={13} aria-hidden="true" />
            </button>
          )}
        </div>
        <div style={{ color: pal.grey, fontSize: 11 }}>
          {lab}
          {onFrontier ? " · on the frontier" : ""}
        </div>
      </div>
      <div
        className="grid border-t"
        style={{ borderColor: pal.hair, gridTemplateColumns: speed ? "1fr 1.2fr 1fr" : "1fr 1.2fr" }}
      >
        {[[axis.format(r.score), "score"], [value, metric], ...(speed ? [[String(speed), "tok/s"]] : [])].map(
          ([big, small], i) => (
            <div key={i} className="px-3 py-1.5" style={i ? { borderLeft: `1px solid ${pal.hair}` } : undefined}>
              <div className="font-mono text-[14px] leading-tight whitespace-nowrap">{big}</div>
              <div style={{ color: pal.grey, fontSize: 10.5 }}>{small}</div>
            </div>
          ),
        )}
      </div>
      {planName && (
        <div
          className="flex items-baseline justify-between gap-3 border-t px-3 py-1.5"
          style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}
        >
          <span className="min-w-0">
            {planName}
            {plan?.promo ? `, ${plan.promo.multiple}x usage to ${promoEnd(plan.promo)}` : ""}
          </span>
          {apiPrice && (
            <span className="whitespace-nowrap">
              <span className="font-mono">{apiPrice}</span> at API price
            </span>
          )}
        </div>
      )}
      {plan?.preliminary && (
        <div
          data-plan-caveat
          className="border-t px-3 py-1.5"
          style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}
        >
          <span className="font-semibold" style={{ color: pal.ink }}>
            {plan.preliminary.label}.
          </span>{" "}
          {plan.preliminary.short}
        </div>
      )}
      {point.users != null && (
        <div className="border-t px-3 py-1.5" style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}>
          Based on{" "}
          <span className="font-mono" style={{ color: point.users < 100 ? pal.ink : undefined }}>
            {point.users.toLocaleString("en-US")}
          </span>{" "}
          T3 Code {point.users === 1 ? "user" : "users"}
          {point.turns != null ? `, ${point.turns.toLocaleString("en-US")} turns` : ""}
          {point.users < 100 ? ". Few users: noisy" : ""}
        </div>
      )}
      {change && (
        <div className="border-t px-3 py-1.5" style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}>
          Since {chartLabel(previous!.r)}:{" "}
          <span className="font-mono" style={{ color: pal.ink }}>
            {change.score >= 0 ? "+" : ""}
            {change.score.toFixed(1)}
          </span>{" "}
          score
          {change.ratio != null && Math.abs(change.ratio - 1) >= 0.005 ? (
            <>
              ,{" "}
              <span className="font-mono" style={{ color: pal.ink }}>
                {Math.round(Math.abs(1 - change.ratio) * 100)}%
              </span>{" "}
              {change.ratio < 1 ? "cheaper" : "more expensive"}
            </>
          ) : null}
        </div>
      )}
      {history.length > 0 && (
        <div className="border-t px-3 py-1.5" style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}>
          <div>
            {history.slice(-7).map((p) => (
              <span key={p.r.variant.id}>
                {p.r.variant.effort === r.variant.effort ? modelLabel(p.r) : chartLabel(p.r)}{" "}
                <span className="font-mono" style={{ color: pal.ink }}>
                  {isThinScore(p.r) ? "~" : ""}
                  {axis.format(p.r.score)}
                </span>
                {isPlaced(p) ? "" : "*"} →{" "}
              </span>
            ))}
            <span style={{ color: pal.ink }}>now</span>
          </div>
          {history.some((p) => isThinScore(p.r)) && <div>~ estimated, this index has little data on it</div>}
          {history.some((p) => !isPlaced(p)) && <div>* no value on this chart, so not drawn</div>}
        </div>
      )}
      {r.effortFit && (
        <div className="border-t px-3 py-1.5" style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}>
          Estimated from {r.effortFit.pairs} benchmarks
          {r.effortFit.range && (
            <>
              , likely <span className="font-mono">{axis.format(r.effortFit.range[0])}</span> to{" "}
              <span className="font-mono">{axis.format(r.effortFit.range[1])}</span>
            </>
          )}
        </div>
      )}
      {r.authorEstimate && (
        <div className="border-t px-3 py-1.5" style={{ borderColor: pal.hair, color: pal.grey, fontSize: 11 }}>
          Estimated by the benchmark&rsquo;s author
        </div>
      )}
      {r.scoreEstimate && (
        <div className="px-3 pb-2" style={{ color: pal.grey, fontSize: 11 }}>
          Estimated: the index lacks its evaluations. From AA Progress Index {Math.round(r.scoreEstimate.progress)}, fit
          on {r.scoreEstimate.pairs} scored efforts (R² {r.scoreEstimate.r2.toFixed(2)}).
        </div>
      )}
    </div>
  );
}
