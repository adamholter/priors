"use client";
import { categoryName } from "@/data/categories";
import type { ModelView } from "@/lib/model-view";
import { markColor, useChartPalette } from "../chart/echarts";
import { Radar, RadarSwatch } from "../chart/Radar";
import type { RadarSeries } from "../chart/radar-view";
import { InfoPop } from "./ModelHeaderParts";
import "../chart/radar.css";

/**
 * The model's shape across categories, over every current benchmark that measured it (the Strengths panel covers only this ranking's
 * benchmarks): a radar against the ranking's leader and the field median, and on a phone the same categories as bars from the middle
 * of the field. A category opens the benchmarks behind it.
 */
export function ModelDomains({
  view,
  color,
  onCategory,
}: {
  view: ModelView;
  color: string;
  onCategory: (cat: string) => void;
}) {
  const pal = useChartPalette();
  const { domains: d, model, lab } = view;
  if (!d) return null;
  // A ranking that leaves the model out compares it with the field median only: the leader's outline would make it a speck at the centre.
  const leader = view.mine.length ? d.leader : undefined;
  const leadColor = !leader
    ? ""
    : leader.labId === lab?.id
      ? pal.ink2
      : markColor(view.labColors[leader.labId], pal, leader.labId);
  const series: RadarSeries[] = [
    { id: "me", name: model.name, color, points: d.me },
    ...(leader
      ? [{ id: leader.id, name: `${leader.name} (#1)`, color: leadColor, dash: "5 4", points: leader.points }]
      : []),
  ];
  const bars = d.axes
    .map((a, i) => ({ cat: a.id.slice(4), value: d.me[i].value ?? 0, at: d.rows[i] }))
    .sort((a, b) => b.value - a.value);
  return (
    <section className="grid gap-3 min-w-0">
      <div className="mp-head">
        <div className="mp-head-title">
          <h2>By category</h2>
          <InfoPop label="About these categories" align="left" wide>
            Over every current benchmark that measured {model.name}, not only this ranking&rsquo;s. A category is its
            average standing among the {d.models} models in this ranking that took the same benchmarks: 100% beat them
            all, 0% trailed them all.
          </InfoPop>
        </div>
      </div>
      <div className="max-sm:hidden grid gap-2 justify-items-center min-w-0 overflow-x-clip">
        <Radar
          axes={d.axes}
          series={series}
          ghost={d.median}
          norm="rank"
          size={290}
          onAxisClick={(id) => onCategory(id.slice(4))}
          axisAction={(name) => `${name} benchmarks`}
          ariaLabel={`${model.name}'s standing in ${d.axes.length} categories, against ${leader?.name ?? "the field median"}`}
        />
        <ul className="rl-legend" aria-label="On the radar">
          {series.map((s) => (
            <li key={s.id}>
              <RadarSwatch color={s.color} dash={s.dash} />
              {s.name}
            </li>
          ))}
          <li className="rl-legend-median">
            <i aria-hidden="true" />
            Field median
          </li>
        </ul>
      </div>
      <ul className="mp-cats sm:hidden">
        {bars.map((r) => (
          <li key={r.cat}>
            <button type="button" onClick={() => onCategory(r.cat)}>
              <span className="truncate">{categoryName(r.cat)}</span>
              <span className="mp-cat-track" aria-hidden="true">
                <b />
                <i
                  style={{
                    left: `${Math.min(50, r.value)}%`,
                    width: `${Math.abs(r.value - 50)}%`,
                    background: r.value >= 50 ? color : "var(--grey)",
                  }}
                />
              </span>
              <span
                className="num"
                title={`#${r.at.rank} of ${r.at.of}, beats ${r.value.toFixed(0)}% of models on average`}
              >
                #{r.at.rank}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
