"use client";
import { labLogo } from "@/data/lab-logos";
import { LabLogo } from "./LabLogo";
import { PlanCaveatSources } from "@/components/PlanCaveatSources";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { IconChevronRight, IconSearch } from "@tabler/icons-react";
import { planNote } from "@/data/plan-notes";
import type { PlanSubsidy, SubsidySeller } from "@/lib/model-availability";
import { measured, searchSellers, times, type Measured } from "@/lib/plan-subsidies";
import { PlanMarket } from "./PlanMarket";
import { useChartPalette } from "./chart/palette-context";
import { markColor } from "./chart/theme-tokens";
import { track } from "@/lib/analytics";
import "./plan-subsidies.css";

type Model = PlanSubsidy["models"][number];
type Scale = { pct: (m: number) => string; share: (m: number) => number; color: (lab: string) => string };
const fee = (v?: number) => (v == null ? "" : `$${Number.isInteger(v) ? v : v.toFixed(2)}/mo`);
const dollars = (v: number) => `$${v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v >= 10 ? 0 : 2)}`;
const medianText = (p: PlanSubsidy) => (p.median ? times(p.median) : "");
/** A plan's monthly fee for the Price order; a plan with none goes last. */
const feeOf = (p: PlanSubsidy) => p.feeUsd ?? Infinity;
const TICKS = [1, 3, 10, 30, 100];
/** How close the pointer (or a finger) must be to a dot, and how close dots must be to share one card. */
const REACH_PX = 16,
  TOUCH_REACH_PX = 22,
  SAME_SPOT_PX = 7;
const GRID = "grid gap-x-4 sm:grid-cols-[minmax(0,330px)_minmax(0,1fr)_52px]";
/** A model another on the same plan beats on score and cost per task: listed, greyed, and left out of the plan's median. */
const notCounted = (m: Model) => m.beatenBy && `Not counted: ${m.beatenBy.name} ${m.beatenBy.why}`;
const dotColor = (m: Model, scale: Scale) => (m.beatenBy ? "var(--grey)" : scale.color(m.lab));

type Spot = { at: number; width: number; models: Measured[] };
/**
 * One plan's models as dots on the shared log scale, with a card for the dot under the pointer. The strip sits inside its
 * row's button, so a click or tap on a dot pins its card instead of toggling the row (Dec 2026: about 200 rageclicks on dots
 * that only answered hover). A click away from any dot still reaches the row; a tap elsewhere or Escape lets the card go.
 */
function PlanStrip({ plan, scale }: { plan: PlanSubsidy; scale: Scale }) {
  const [hover, setHover] = useState<Spot | null>(null),
    [pinned, setPinned] = useState(false),
    dots = measured(plan.models);
  const strip = useRef<HTMLSpanElement>(null),
    touch = useRef(false);
  const spotAt = (el: HTMLElement, clientX: number): Spot | null => {
    const box = el.getBoundingClientRect(),
      x = clientX - box.left,
      px = (m: Measured) => scale.share(m.multiple) * box.width;
    const near = dots.reduce<Measured | null>(
      (a, m) => (!a || Math.abs(px(m) - x) < Math.abs(px(a) - x) ? m : a),
      null,
    );
    if (!near || Math.abs(px(near) - x) > (touch.current ? TOUCH_REACH_PX : REACH_PX)) return null;
    return { at: px(near), width: box.width, models: dots.filter((m) => Math.abs(px(m) - px(near)) <= SAME_SPOT_PX) };
  };
  const move = (e: MouseEvent<HTMLElement>) => {
    if (!pinned && !touch.current) setHover(spotAt(e.currentTarget, e.clientX));
  };
  const click = (e: MouseEvent<HTMLElement>) => {
    const spot = spotAt(e.currentTarget, e.clientX);
    if (!spot) {
      setPinned(false);
      setHover(null);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    const same = pinned && hover?.models[0]?.id === spot.models[0].id;
    setPinned(!same);
    setHover(same ? null : spot);
  };
  useEffect(() => {
    if (!pinned) return;
    const away = (e: PointerEvent) => {
      if (!strip.current?.contains(e.target as Node)) {
        setPinned(false);
        setHover(null);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(false);
        setHover(null);
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [pinned]);
  if (!dots.length) return <span className="cap block leading-[21px]">not measured</span>;
  return (
    <span
      ref={strip}
      className="sub-strip relative block h-[21px]"
      aria-hidden="true"
      onPointerDown={(e) => {
        touch.current = e.pointerType !== "mouse";
      }}
      onMouseMove={move}
      onMouseLeave={() => {
        if (!pinned) setHover(null);
      }}
      onClick={click}
    >
      <i className="absolute left-0 right-0 top-[10px] h-px bg-hair" />
      {dots.map((m) => (
        <i
          key={m.id}
          className="absolute top-[6px] -ml-[4.5px] w-[9px] h-[9px] rounded-full transition-transform"
          style={{
            left: scale.pct(m.multiple),
            background: dotColor(m, scale),
            opacity: m.beatenBy ? 0.6 : undefined,
            boxShadow: "0 0 0 1px var(--bone)",
            transform: hover?.models.includes(m) ? "scale(1.45)" : undefined,
          }}
        />
      ))}
      {hover && (
        <span
          className="absolute bottom-[calc(100%+6px)] z-20 w-[230px] grid gap-1 rounded-[4px] border hairline px-2.5 py-2 pointer-events-none shadow-lg"
          style={{ left: Math.max(0, Math.min(hover.at - 115, hover.width - 230)), background: "var(--white)" }}
        >
          {hover.models.slice(0, 5).map((m) => (
            <span
              key={m.id}
              className={`grid grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-2 text-[12.5px] ${m.beatenBy ? "text-grey" : ""}`}
            >
              <i className="w-2 h-2 rounded-full" style={{ background: dotColor(m, scale) }} />
              <span className="truncate">{m.name}</span>
              <span className="num">{times(m.multiple)}</span>
            </span>
          ))}
          {hover.models.length === 1 && plan.feeUsd != null && (
            <span className="cap">
              {dollars(plan.feeUsd * hover.models[0].multiple)} of API use for {dollars(plan.feeUsd)}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

/** Keeps what it opened, so closing can animate too. `eager` content is there from the start and only animates when it is switched. */
function Collapse({ open, eager, children }: { open: boolean; eager?: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(open || !!eager);
  if (open && !seen) setSeen(true);
  return (
    <div className="sub-collapse" data-open={open} data-eager={eager || undefined} inert={!open}>
      <div className="sub-clip">{seen && children}</div>
    </div>
  );
}
const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** A plan's models, then the way back to the main page's cost chart, which prices each model at its plan (subscription pricing is its default). */
function ModelBars({ models, scale, seller, plan }: { models: Model[]; scale: Scale; seller: string; plan: string }) {
  const note = planNote(plan);
  return (
    <>
      <ul className="sub-models pt-1">
        {models.map((m, i) => (
          <li
            key={m.id}
            style={order(i)}
            className={`${GRID} items-center gap-y-1 py-[5px] text-[13px]`}
            data-beaten={m.beatenBy ? "" : undefined}
            title={notCounted(m) || (m.halfLimit ? "Counts the half of the weekly limit Fable can use" : undefined)}
          >
            <span className="min-w-0 flex items-baseline gap-2 pl-[42px]">
              {m.beatenBy && <span className="sr-only">{notCounted(m)}.</span>}
              <Link
                href={`/models/${encodeURIComponent(m.id)}` as "/"}
                prefetch={false}
                className="truncate hover:underline"
                title={m.name}
              >
                {m.name}
              </Link>
              {m.preliminary ? (
                <span className="cap shrink-0" title={`${m.preliminary.short} ${m.preliminary.note}`}>
                  {m.preliminary.label.toLowerCase()}
                </span>
              ) : (
                m.assumed && <span className="cap shrink-0">assumed</span>
              )}
              {m.multiple != null && <span className="num ml-auto shrink-0 sm:hidden">{times(m.multiple)}</span>}
            </span>
            {m.multiple != null ? (
              <span className="relative block h-[7px] max-sm:ml-[42px] rounded-[2px] bg-hair-2" aria-hidden="true">
                <i
                  className="sub-bar absolute inset-y-0 left-0 rounded-[2px]"
                  style={{ width: `max(3px, ${scale.pct(m.multiple)})`, background: dotColor(m, scale) }}
                />
              </span>
            ) : (
              <span className="cap max-sm:ml-[42px]">not measured</span>
            )}
            <span className="num text-right max-sm:hidden">{m.multiple != null ? times(m.multiple) : ""}</span>
            <PlanCaveatSources caveat={m.preliminary} className="col-span-full pl-[42px]" />
          </li>
        ))}
      </ul>
      {note && (
        <p className="cap max-w-[640px] pt-1 pl-[42px]">
          {note.note}
          {note.source && (
            <>
              {" "}
              <a href={note.source} target="_blank" rel="noreferrer" className="underline hover:text-ink">
                SemiAnalysis
              </a>
            </>
          )}
        </p>
      )}
      <p className="sub-more pb-3 pt-1 pl-[42px]">
        <Link
          href={"/builder#cost" as "/"}
          prefetch={false}
          onClick={() => track("subsidies_interacted", { action: "cost_link", seller, plan })}
        >
          See subscription cost chart
        </Link>
      </p>
    </>
  );
}

/** The seller's logo: its id is a lab or seller id in `data/lab-logos.ts`; an unlisted plan name is tried by its first word ("Perplexity Max"). */
function Logo({ seller }: { seller: SubsidySeller }) {
  const first = seller.name.split(/\s+/)[0];
  return <LabLogo lab={labLogo(seller.id) ? seller.id : first} name={seller.name} size={20} />;
}

/** Plans by the company selling them. A row shows the company's default plan on one log scale of API value per dollar; opening it shows every plan it sells. */
export function PlanSubsidies({
  sellers,
  labColors,
  scores = {},
}: {
  sellers: SubsidySeller[];
  labColors: Record<string, string | undefined>;
  scores?: Record<string, number>;
}) {
  const pal = useChartPalette();
  const [query, setQuery] = useState(""),
    [open, setOpen] = useState<Record<string, boolean>>({}),
    [picked, setPicked] = useState<Record<string, string>>({});
  // Value (the subsidy, the default) or Price: companies by their default plan's monthly fee, and each company's plans cheapest first.
  const [byPrice, setByPrice] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    typed = useDeferredValue(query);
  const high = Math.max(
    100,
    ...sellers.flatMap((s) => s.plans.flatMap((p) => measured(p.models).map((m) => m.multiple))),
  );
  const scale: Scale = useMemo(() => {
    const share = (m: number) => Math.log(Math.max(m, 1)) / Math.log(high);
    return {
      share,
      pct: (m) => `${(share(m) * 100).toFixed(2)}%`,
      color: (lab) => markColor(labColors[lab], pal, lab),
    };
  }, [high, labColors, pal]);
  const searching = !!query.trim(),
    found = useMemo(() => searchSellers(sellers, query), [sellers, query]);
  const shown = useMemo(
    () =>
      byPrice
        ? [...found].sort(
            (a, b) => feeOf(a.deep ? a.plans[0] : a.s.plans[0]) - feeOf(b.deep ? b.plans[0] : b.s.plans[0]),
          )
        : found,
    [found, byPrice],
  );
  // The chart follows the search a beat behind the typing, so the list stays quick.
  const hits = useMemo(() => (typed.trim() ? searchSellers(sellers, typed) : null), [sellers, typed]);
  /** A point on the chart opens its company's row on that plan, scrolls to it and hands it the focus. */
  const pick = useCallback((seller: string, plan: string) => {
    setOpen((v) => ({ ...v, [seller]: true }));
    setPicked((v) => ({ ...v, [seller]: plan }));
    requestAnimationFrame(() => {
      const row = root.current?.querySelector<HTMLElement>(`[data-seller="${CSS.escape(seller)}"]`);
      if (!row) return;
      const tier = [...row.querySelectorAll<HTMLButtonElement>(".sub-plans button[aria-pressed]")].find(
        (b) => b.dataset.plan === plan,
      );
      row.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
      (tier ?? row.querySelector<HTMLButtonElement>(":scope > button"))?.focus({ preventScroll: true });
      row.removeAttribute("data-found");
      requestAnimationFrame(() => row.setAttribute("data-found", ""));
    });
  }, []);
  // The header search links a plan as ?seller=&plan=: open it as a chart point would.
  const params = useSearchParams(),
    linked = params.get("seller"),
    linkedPlan = params.get("plan");
  useEffect(() => {
    const s = linked && sellers.find((x) => x.id === linked);
    if (!s) return;
    const frame = requestAnimationFrame(() =>
      pick(s.id, s.plans.some((p) => p.plan === linkedPlan) ? linkedPlan! : s.plans[0].plan),
    );
    return () => cancelAnimationFrame(frame);
  }, [linked, linkedPlan, sellers, pick]);
  return (
    <div ref={root} className="sub-root grid gap-5" data-searching={searching ? "" : undefined}>
      <PlanMarket sellers={sellers} labColors={labColors} scores={scores} hits={hits} onPick={pick} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative block w-full max-w-[420px]">
          <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey" aria-hidden="true" />
          <input
            className="inp !pl-9 h-[44px] !text-[14px]"
            value={query}
            placeholder="Search companies, plans or models"
            aria-label="Search companies, plans or models"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="seg" role="group" aria-label="Sort plans by">
          {(
            [
              ["Value", false],
              ["Price", true],
            ] as const
          ).map(([name, on]) => (
            <button
              key={name}
              type="button"
              className="!px-3 min-h-[36px] max-sm:min-h-[44px] text-[13px]"
              aria-pressed={byPrice === on}
              onClick={() => {
                if (byPrice !== on) track("subsidies_interacted", { action: "sort", by: name.toLowerCase() });
                setByPrice(on);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className={`${GRID} max-sm:hidden pb-1 border-b hairline`}>
          <span />
          <div className="relative h-4">
            {TICKS.filter((t) => t <= high).map((t, i) => (
              <span
                key={t}
                className={`cap absolute ${i === 0 ? "" : "-translate-x-1/2"}`}
                style={{ left: scale.pct(t) }}
              >
                {t}x
              </span>
            ))}
          </div>
          <span className="cap text-right">median</span>
        </div>
        {!shown.length && <p className="cap py-10 text-center">Nothing matches.</p>}
        {shown.map((hit) => {
          const s = hit.s;
          // An empty pick means the visitor closed every plan of this company.
          const main = hit.deep ? hit.plans[0] : s.plans[0],
            expanded = open[s.id] ?? hit.deep,
            choice = picked[s.id] === "" ? undefined : (hit.plans.find((p) => p.plan === picked[s.id]) ?? main);
          const plans = byPrice ? [...hit.plans].sort((a, b) => feeOf(a) - feeOf(b)) : hit.plans;
          const modelsOf = (p: PlanSubsidy) => (hit.models ? p.models.filter((m) => hit.models!.has(m.id)) : p.models);
          return (
            <section key={s.id} className="sub-seller border-b hairline" data-seller={s.id} data-expanded={expanded}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => {
                  setOpen((v) => ({ ...v, [s.id]: !expanded }));
                  track("subsidies_interacted", { action: "seller_toggle", seller: s.id, open: !expanded });
                }}
                className={`${GRID} -mx-2 w-[calc(100%+16px)] px-2 text-left items-center gap-y-1 py-2 min-h-[48px] rounded-[3px] transition-colors duration-150 [@media(hover:hover)]:hover:bg-hair-2`}
              >
                <span className="min-w-0 flex items-center gap-2 text-[14px]">
                  <IconChevronRight
                    size={14}
                    className={`shrink-0 text-grey transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
                    aria-hidden="true"
                  />
                  <Logo seller={s} />
                  <span className="shrink-0">{s.name}</span>
                  <span className="cap truncate" title={main.plan}>
                    {main.plan}
                  </span>
                  <span className="cap shrink-0">{fee(main.feeUsd)}</span>
                  <span className="num text-[13px] ml-auto sm:hidden">{medianText(main)}</span>
                </span>
                <PlanStrip plan={main} scale={scale} />
                <span className="num text-[13px] text-right max-sm:hidden">{medianText(main)}</span>
              </button>
              <Collapse open={expanded}>
                {hit.plans.length === 1 ? (
                  <ModelBars models={modelsOf(hit.plans[0])} scale={scale} seller={s.id} plan={hit.plans[0].plan} />
                ) : (
                  <div className="sub-plans pb-2">
                    {plans.map((p, i) => {
                      const on = p.plan === choice?.plan;
                      return (
                        <div key={p.plan} style={order(i)}>
                          <button
                            type="button"
                            aria-pressed={on}
                            data-plan={p.plan}
                            onClick={() => {
                              setPicked((v) => ({ ...v, [s.id]: on ? "" : p.plan }));
                              track("subsidies_interacted", {
                                action: "plan_select",
                                seller: s.id,
                                plan: p.plan,
                                open: !on,
                              });
                            }}
                            className={`${GRID} -mx-2 w-[calc(100%+16px)] px-2 text-left items-center gap-y-1 py-1.5 min-h-[40px] max-sm:min-h-[48px] rounded-[3px] transition-colors duration-150 [@media(hover:hover)]:hover:bg-hair-2 ${on ? "bg-hair-2" : ""}`}
                          >
                            <span className="min-w-0 flex items-baseline gap-2 pl-[42px] text-[13px]">
                              <span
                                className={`truncate transition-colors duration-150 ${on ? "text-indigo" : ""}`}
                                title={p.plan}
                              >
                                {p.plan}
                              </span>
                              <span className="cap shrink-0">{fee(p.feeUsd)}</span>
                              {p === s.plans[0] && <span className="cap shrink-0">default</span>}
                              <span className="num ml-auto sm:hidden">{medianText(p)}</span>
                            </span>
                            <PlanStrip plan={p} scale={scale} />
                            <span className="num text-[13px] text-right max-sm:hidden">{medianText(p)}</span>
                          </button>
                          <Collapse open={on} eager>
                            <ModelBars models={modelsOf(p)} scale={scale} seller={s.id} plan={p.plan} />
                          </Collapse>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Collapse>
            </section>
          );
        })}
      </div>
    </div>
  );
}
