"use client";
import Link from "next/link";
import { LabLogo } from "@/components/LabLogo";
import { bestValue } from "@/lib/best-value";
import type { ModelAvailability } from "@/lib/model-availability";
import type { ModelView } from "@/lib/model-view";
import { usd } from "@/lib/plan-text";
import { OWN_KEY, rankParam, type RankingOption } from "@/lib/model-ranking-param";
import { pct, unrankedLine, type RankSummary } from "@/lib/model-rank-text";
import type { OwnRanking } from "@/lib/model-ranks";
import { usePhone } from "../builder-size";
import { Computing, InfoPop, Score } from "./ModelHeaderParts";
import { RankMenu } from "./RankMenu";
import { labPath } from "@/lib/lab-path";

export interface ModelHeaderProps {
  view: ModelView;
  summary?: string;
  availability?: ModelAvailability;
  options: RankingOption[];
  current: string;
  onPick: (param: string) => void;
  /** Where the model stands in each ranking on offer, by option key; a ranking not yet worked out is missing. */
  ranks: Record<string, RankSummary | undefined>;
  /** The ranking made for a model no standard ranking places, when it is on offer. */
  own?: OwnRanking;
  /** The chosen ranking is still downloading, or could not. */
  pending: boolean;
  error: string;
  retry: () => void;
  /** The picker opened or closed. */
  onMenu: (open: boolean) => void;
  /** Open the list of every benchmark. */
  onShowAll: () => void;
}

/**
 * The model's name and facts at the left, its score at the right: the number, its place, the ranking it is placed in (a menu that
 * lists where the model stands in every ranking), and for a model no standard ranking places, the ranking made from its own benchmarks.
 */
export function ModelHeader({
  view,
  summary,
  availability,
  options,
  current,
  onPick,
  ranks,
  own,
  pending,
  error,
  retry,
  onMenu,
  onShowAll,
}: ModelHeaderProps) {
  const { model, lab, mine } = view;
  const top = mine[0];
  const cur = options.find((o) => rankParam(o) === current) ?? options[0];
  const onOwn = cur?.key === OWN_KEY;
  // No score yet, and a ranking on its way: show the shape of one.
  const computing = pending && !top;
  const align = usePhone() ? "left" : "right";
  return (
    <section className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] items-end">
      {/* On a phone the score comes before Compare, so it is on the first screen. */}
      <div className="max-sm:contents">
        <div className="min-w-0 grid gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {lab && <LabLogo lab={lab.id} name={lab.name} color={lab.color} size={34} />}
            <h1 className="mp-h1">{model.name}</h1>
          </div>
          {summary && <p className="text-[13.5px] text-ink-2 max-w-[70ch]">{summary}</p>}
          <Facts view={view} availability={availability} onShowAll={onShowAll} />
        </div>
        <Rivals view={view} />
      </div>
      <div className="min-w-0 max-sm:order-2 grid gap-2 justify-items-end text-right max-sm:justify-items-start max-sm:text-left">
        {computing ? (
          <Computing />
        ) : top ? (
          <div className="grid gap-2 justify-items-end max-sm:justify-items-start">
            <Score value={top.score} dim={pending || !!error} />
            <p className="text-[13.5px] leading-[1.4] text-ink-2 flex items-center gap-1.5">
              #{view.place + 1} of {view.models} models
              {!onOwn && <ScoreInfo view={view} ranking={cur?.label} align={align} />}
            </p>
          </div>
        ) : (
          <Unranked
            view={view}
            options={options}
            current={cur}
            ranks={ranks}
            onPick={onPick}
            onShowAll={onShowAll}
            dim={pending || !!error}
          />
        )}
        {error && (
          <p className="cap" role="status">
            Could not load.{" "}
            <button type="button" className="hit underline hover:text-ink" onClick={retry}>
              Retry
            </button>
          </p>
        )}
        <RankMenu
          options={options}
          current={current}
          onPick={onPick}
          ranks={ranks}
          busy={pending && !computing}
          onOpenChange={onMenu}
        />
        {pending && (
          <span role="status" className="sr-only">
            Loading this ranking
          </span>
        )}
        {onOwn && !computing && (
          <OwnNote
            own={own}
            general={options.find((o) => o.key === "preset:general")?.label ?? "General frontier"}
            placed={!!ranks["preset:general"]?.standing}
            align={align}
            view={view}
          />
        )}
      </div>
    </section>
  );
}

/** The comparisons most people came for, one tap each. */
function Rivals({ view }: { view: ModelView }) {
  const compare = `/models/${encodeURIComponent(view.model.id)}/compare`;
  return (
    <nav className="mp-rivals" aria-label="Compare">
      {view.rivals.length > 0 && <span>Compare with</span>}
      {view.rivals.map((m) => (
        <Link key={m.id} href={`${compare}?with=${encodeURIComponent(m.id)}` as "/"} prefetch={false}>
          <LabLogo lab={m.labId} name="" color={view.labColors[m.labId]} size={16} />
          {m.name}
        </Link>
      ))}
      <Link href={compare as "/"} prefetch={false}>
        {view.rivals.length ? "Another model" : "Compare with another model"}
      </Link>
    </nav>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return d ? `${MONTHS[m - 1]} ${d}, ${y}` : iso;
};
const tokenCount = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`);

/** The loose facts about a model, as one line: who made it and when, how widely it is measured, and what it costs and holds. */
function Facts({
  view,
  availability,
  onShowAll,
}: {
  view: ModelView;
  availability?: ModelAvailability;
  onShowAll: () => void;
}) {
  const { model, lab, measured, mine, cost } = view;
  const api = availability ? bestValue(availability).api : undefined;
  const speed = cost.rows.find((r) => r.id === mine[0]?.id)?.speed;
  const context = Math.max(0, ...(availability?.providers.map((p) => p.context ?? 0) ?? []));
  const items = [
    lab && (
      <Link key="lab" href={labPath(lab.id) as "/"} prefetch={false} className="mp-link">
        {lab.name}
      </Link>
    ),
    model.releaseDate && (
      <span key="date" title={`Released ${model.releaseDate}`}>
        {day(model.releaseDate)}
      </span>
    ),
    <button key="n" type="button" className="mp-link hit" onClick={onShowAll}>
      {measured} benchmark{measured === 1 ? "" : "s"}
    </button>,
    api && (
      <span key="price" title={`Cheapest API: ${api.provider}`}>
        {usd(api.input!)} in, {usd(api.output!)} out per 1M
      </span>
    ),
    speed != null && speed > 0 && (
      <span key="speed" title="Output speed">
        {Math.round(speed)} tok/s
      </span>
    ),
    context > 0 && <span key="context">{tokenCount(context)} context</span>,
    model.openWeights && <span key="open">Open weights</span>,
  ].filter(Boolean);
  return (
    <p className="mp-facts">
      {items.map((x, i) => (
        <span key={i}>{x}</span>
      ))}
    </p>
  );
}

/** The info icon beside a ranked score: what the number is, and what is estimated in it. */
function ScoreInfo({ view, ranking, align }: { view: ModelView; ranking?: string; align: "left" | "right" }) {
  const share = view.mine[0]?.measuredShare ?? 0;
  return (
    <InfoPop label="About this score" align={align}>
      <span className="block">
        {view.weighted === 1 ? (
          <>This model&apos;s published score on {ranking}.</>
        ) : (
          <>
            {view.outOf100 ? "A score out of 100: the" : "The"} weighted mean of {view.weighted} benchmarks in {ranking}
            .
          </>
        )}
        {view.loose && ` ${pct(share)} of the mix is measured for this model, the rest is estimated.`}
      </span>
      <a href={view.builderHref} className="model-head-link mt-2 inline-block text-ink">
        See the mix in the builder
      </a>
    </InfoPop>
  );
}

/** Under the score of a model ranked on its own benchmarks: that it is not placed in the standard ranking, and how this ranking is made. */
function OwnNote({
  own,
  general,
  placed,
  align,
  view,
}: {
  own?: OwnRanking;
  general: string;
  placed: boolean;
  align: "left" | "right";
  view: ModelView;
}) {
  const n = own?.benchmarks.length ?? view.weighted;
  return (
    <p className="cap flex items-center gap-1.5 justify-end max-sm:justify-start">
      {placed ? "On its own benchmarks" : `Not ranked in ${general}`}
      <InfoPop label="About this ranking" align={align} wide>
        <span className="block">
          {placed ? "This ranking" : `${general} needs more of its benchmarks than this model has. This ranking`} uses
          the {n} it has the most company on, at equal weight, so its score is not comparable with scores in {general}.
        </span>
        {own && (
          <span className="mt-2 grid gap-y-1">
            {own.benchmarks.map((b) => (
              <span key={b.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-ink">{b.name}</span>
                <span className="cap shrink-0">{b.models} models</span>
              </span>
            ))}
          </span>
        )}
        <a href={view.builderHref} className="model-head-link mt-2.5 inline-block text-ink">
          Open in builder
        </a>
      </InfoPop>
    </p>
  );
}

/** A ranking that leaves the model out: why, another ranking that does place it (one tap), and its benchmarks. */
function Unranked({
  view,
  options,
  current,
  ranks,
  onPick,
  onShowAll,
  dim,
}: {
  view: ModelView;
  options: RankingOption[];
  current?: RankingOption;
  ranks: Record<string, RankSummary | undefined>;
  onPick: (param: string) => void;
  onShowAll: () => void;
  dim: boolean;
}) {
  const where = options.find((o) => o.key !== current?.key && ranks[o.key]?.standing);
  const place = where && ranks[where.key]!.standing!;
  return (
    <>
      <p className={`font-serif text-[30px] leading-[1.1] text-ink-2 model-head-fade ${dim ? "model-head-dim" : ""}`}>
        Not ranked
      </p>
      {view.unranked && <p className="cap">{unrankedLine(view.unranked)}</p>}
      {where && place && (
        <button
          type="button"
          className="model-head-link hit text-[13px] text-ink-2 text-left"
          onClick={() => onPick(rankParam(where))}
        >
          Ranked #{place.rank} of {place.of} in {where.label}
        </button>
      )}
      {view.others > 0 && (
        <button type="button" className="model-head-link hit text-[13px] text-ink-2 text-left" onClick={onShowAll}>
          See its {view.measured} benchmarks
        </button>
      )}
    </>
  );
}
