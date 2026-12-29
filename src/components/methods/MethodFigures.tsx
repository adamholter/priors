/** The methodology pages' own figures. No state here; every mark is today's data or a rule the page states. */
import { curveAt, frame } from "./figure-math";
import { adjustments, COLUMNS, signed } from "./bench-text";
import { Fold } from "./MethodShell";
import type {
  Bench,
  BenchData,
  CostExample,
  Part,
  RuleData,
  ScoringData,
  SpeedExample,
  Tier,
  Traced,
} from "./method-types";

/* ---------- the three methods in small ---------- */

/** The weighted average as one 0 to 100 track: each benchmark's share of its score, end to end. */
export function AvgGlyph({ model }: { model: Traced }) {
  const parts = [...(model.average.parts ?? [])].sort((a, b) => b.share * b.value - a.share * a.value);
  return (
    <span className="mth-avg-glyph" aria-hidden="true">
      {parts.length ? (
        parts.map((p) => <i key={p.name} style={{ width: `${p.share * p.value}%` }} />)
      ) : (
        <i style={{ width: `${model.average.score}%` }} />
      )}
    </span>
  );
}
export function IrtGlyph({ d, ability }: { d: ScoringData; ability: number }) {
  const f = frame(220, 56, d.irtX, [0, 100], { l: 3, r: 3, t: 5, b: 5 });
  return (
    <svg className="mth-glyph" viewBox="0 0 220 56" aria-hidden="true">
      {d.irtCurves.map((c) => {
        const i = d.picked.indexOf(c.id);
        return (
          <path
            key={c.id}
            className={i < 0 ? "faint" : `curve c${i}`}
            style={i < 0 ? undefined : { strokeWidth: 1.6 }}
            d={f.line((v) => curveAt(c, v))}
          />
        );
      })}
      <line className="mth-here" x1={f.sx(ability)} x2={f.sx(ability)} y1={2} y2={54} />
    </svg>
  );
}
export function EciGlyph({ d, theta }: { d: ScoringData; theta: number }) {
  const xs = d.eciAll.map((m) => m.x),
    x: [number, number] = [Math.min(...xs, theta), Math.max(...xs, theta)],
    at = (v: number) => d.line.shift + d.line.scale * v;
  const f = frame(220, 56, x, [at(x[0]), at(x[1])], { l: 4, r: 6, t: 6, b: 6 });
  return (
    <svg className="mth-glyph" viewBox="0 0 220 56" aria-hidden="true">
      <path
        className="curve c1"
        style={{ strokeWidth: 1.6 }}
        d={`M${f.sx(x[0])} ${f.sy(at(x[0]))}L${f.sx(x[1])} ${f.sy(at(x[1]))}`}
      />
      {d.eciAll.map((m) => (
        <circle key={m.name} className="mth-pt" cx={f.sx(m.x).toFixed(1)} cy={f.sy(m.y).toFixed(1)} r={1.5} />
      ))}
      <circle className="d1 knob" style={{ strokeWidth: 1.5 }} cx={f.sx(theta)} cy={f.sy(at(theta))} r={4.5} />
    </svg>
  );
}

/* ---------- the same mix, three ways ---------- */

const METHODS = [
  { key: "average", name: "Weighted average", short: "Avg" },
  { key: "irt", name: "IRT ability", short: "IRT" },
  { key: "eci", name: "ECI-style", short: "ECI" },
] as const;

/** Where each model ranks under each method. */
export function RankPlot({ models }: { models: Traced[] }) {
  const worst = Math.max(...models.flatMap((m) => METHODS.map((k) => m[k.key].rank))),
    at = (rank: number) => `${((rank - 1) / Math.max(1, worst - 1)) * 100}%`;
  const ticks = [...new Set([1, 5, 10, worst].filter((t) => t <= worst && (t === worst || worst - t > 2)))];
  return (
    <div className="mth-ranks">
      <div className="mth-key">
        {METHODS.map((k) => (
          <span key={k.key}>
            <i className={`mth-m mth-${k.key}`} />
            {k.name}
          </span>
        ))}
      </div>
      <div className="mth-rank-row mth-rank-head" aria-hidden="true">
        <span>Rank</span>
        <span className="mth-rank-plot">
          {ticks.map((t) => (
            <em key={t} style={{ left: at(t) }}>
              {t}
            </em>
          ))}
        </span>
        {METHODS.map((k) => (
          <b key={k.key}>{k.short}</b>
        ))}
      </div>
      {models.map((m) => (
        <div key={m.id} className="mth-rank-row">
          <span className="mth-rank-name">{m.name}</span>
          <span className="mth-rank-plot" aria-hidden="true">
            {METHODS.map((k, i) => (
              <i
                key={k.key}
                className={`mth-m mth-${k.key}`}
                style={{ left: at(m[k.key].rank), top: `${5 + i * 7}px` }}
                title={`${m[k.key].label}: ${m[k.key].score.toFixed(1)}, rank ${m[k.key].rank} under ${k.name}`}
              />
            ))}
          </span>
          {METHODS.map((k) => (
            <b key={k.key} className={`mth-${k.key}`}>
              <span className="sr-only">{k.name} rank </span>
              {m[k.key].rank}
            </b>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The production table: top ten under each method, scores and likely ranges. */
export function ScoreTable({ d }: { d: ScoringData }) {
  const cell = (r?: { name: string; score: number; range?: [number, number] }) =>
    r && (
      <>
        <span className="text-ink">{r.name}</span> <span className="num">{r.score.toFixed(1)}</span>
        {r.range && (
          <span className="num block text-grey">
            {r.range[0].toFixed(1)} to {r.range[1].toFixed(1)}
          </span>
        )}
      </>
    );
  return (
    <>
      <table className="mth-table mth-wide-only">
        <thead>
          <tr className="cap">
            <th>#</th>
            <th>Weighted average</th>
            <th>IRT ability</th>
            <th>ECI-style</th>
          </tr>
        </thead>
        <tbody>
          {d.table.average.map((a, i) => (
            <tr key={a.name}>
              <td className="num">{i + 1}</td>
              <td>{cell(a)}</td>
              <td>{cell(d.table.irt[i])}</td>
              <td>{cell(d.table.eci[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mth-narrow-only mth-lists">
        {(
          [
            ["Weighted average", d.table.average],
            ["IRT ability", d.table.irt],
            ["ECI-style", d.table.eci],
          ] as const
        ).map(([name, rows]) => (
          <div key={name}>
            <h4>{name}</h4>
            <ol>
              {rows.map((r, i) => (
                <li key={r.name}>
                  <span className="num">{i + 1}</span>
                  <span>{cell(r)}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- the eight parts' rules ---------- */

const W = 320,
  H = 156;
interface Rule {
  x: [number, number];
  scale?: (v: number) => number;
  line: [number, number][];
  ticks: [number, string][];
  xTitle: string;
  yTitle: string;
}
const RULES: Partial<Record<Part["id"], Rule>> = {
  recency: {
    x: [0, 1095],
    line: [
      [0, 100],
      [90, 100],
      [730, 0],
      [1095, 0],
    ],
    ticks: [
      [90, "90 days"],
      [365, "1 year"],
      [730, "2 years"],
      [1095, "3+"],
    ],
    xTitle: "Age of the benchmark",
    yTitle: "Score",
  },
  frontier: {
    x: [0, 75],
    line: [
      [0, 100],
      [7, 100],
      [60, 0],
      [75, 0],
    ],
    ticks: [
      [0, "0"],
      [7, "7"],
      [30, "30"],
      [60, "60"],
      [75, "75+"],
    ],
    xTitle: "Days from a model's release to its score",
    yTitle: "Credit for one model",
  },
  size: {
    x: [Math.log10(4), Math.log10(3000)],
    scale: (v) => Math.log10(Math.max(4, v)),
    line: [
      [4, 0],
      [10, 0],
      [1000, 100],
      [3000, 100],
    ],
    ticks: [
      [10, "10"],
      [100, "100"],
      [1000, "1,000"],
    ],
    xTitle: "Tasks scored (log scale)",
    yTitle: "Score",
  },
  efforts: {
    x: [0, 100],
    line: [
      [0, 0],
      [50, 100],
      [100, 100],
    ],
    ticks: [
      [0, "0%"],
      [25, "25%"],
      [50, "50%"],
      [75, "75%"],
      [100, "100%"],
    ],
    xTitle: "Share of its models measured at 2+ efforts",
    yTitle: "Score",
  },
  breadth: {
    x: [0, 80],
    line: [
      [0, 0],
      [40, 100],
      [80, 100],
    ],
    ticks: [
      [0, "0"],
      [20, "20"],
      [40, "40"],
      [60, "60"],
      [80, "80+"],
    ],
    xTitle: "Models measured",
    yTitle: "Score",
  },
};

function CurveRule({
  id,
  rule,
  values,
  mark,
}: {
  id: Part["id"];
  rule: Rule;
  values: number[];
  mark?: { x: number; score: number };
}) {
  const f = frame(W, H, rule.x, [0, 100], { l: 28, r: 14, t: 20, b: 38 }),
    sc = rule.scale ?? ((v: number) => v);
  const px = (v: number) => f.sx(Math.max(rule.x[0], Math.min(rule.x[1], sc(v)))),
    base = H - f.b;
  const flip = mark && px(mark.x) > W - 90;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${rule.yTitle} against ${rule.xTitle.toLowerCase()}.${values.length ? ` ${values.length} benchmarks are marked along the axis.` : ""}`}
    >
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line className="gridline" x1={f.l} x2={W - f.r} y1={f.sy(v)} y2={f.sy(v)} />
          <text className="n" x={f.l - 5} y={f.sy(v) + 3.5} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {values.map((v, i) => (
        <line key={i} className="mth-rug" x1={px(v)} x2={px(v)} y1={base - 1} y2={base - 8} />
      ))}
      <line className="axis" x1={f.l} x2={W - f.r} y1={base} y2={base} />
      {rule.ticks.map(([v, t], i) => (
        <text
          key={t}
          className="n"
          x={px(v)}
          y={base + 14}
          textAnchor={i === rule.ticks.length - 1 && px(v) > W - 30 ? "end" : "middle"}
        >
          {t}
        </text>
      ))}
      <text x={f.l} y={11}>
        {rule.yTitle}
      </text>
      <text x={(f.l + W - f.r) / 2} y={H - 5} textAnchor="middle">
        {rule.xTitle}
      </text>
      <path
        className="curve ink-line"
        d={rule.line.map(([x, y], i) => `${i ? "L" : "M"}${px(x).toFixed(1)} ${f.sy(y).toFixed(1)}`).join("")}
      />
      {mark && (
        <g>
          <line className="mth-here" x1={px(mark.x)} x2={px(mark.x)} y1={f.t} y2={base} />
          {id !== "frontier" && <circle className="d0 knob" cx={px(mark.x)} cy={f.sy(mark.score)} r={5} />}
          <text
            className="accent halo"
            x={px(mark.x) + (flip ? -7 : 7)}
            y={f.sy(id === "frontier" ? 45 : mark.score < 25 ? 22 : mark.score - 16) + 3}
            textAnchor={flip ? "end" : "start"}
          >
            {id === "frontier" ? `median ${Math.round(mark.x)} d` : `scores ${mark.score}`}
          </text>
        </g>
      )}
    </svg>
  );
}

function Bars({
  items,
  label,
  line,
}: {
  items: { name: string; value: number; more?: number; on?: boolean; moreOn?: boolean; note?: string }[];
  label: string;
  line?: number;
}) {
  const f = frame(W, H, [0, items.length], [0, 100], { l: 28, r: 6, t: 20, b: 38 }),
    base = H - f.b,
    step = (W - f.l - f.r) / items.length,
    bw = Math.min(40, step - 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line className="gridline" x1={f.l} x2={W - f.r} y1={f.sy(v)} y2={f.sy(v)} />
          <text className="n" x={f.l - 5} y={f.sy(v) + 3.5} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      <text x={f.l} y={11}>
        Score
      </text>
      {items.map((it, i) => {
        const x = f.l + i * step + (step - bw) / 2,
          mid = x + bw / 2;
        return (
          <g key={it.name}>
            {it.more != null && (
              <>
                <rect
                  className={it.moreOn ? "mth-bar-more is-on" : "mth-bar-more"}
                  x={x}
                  y={f.sy(it.more)}
                  width={bw}
                  height={f.sy(it.value) - f.sy(it.more)}
                />
                <text className={`n${it.moreOn ? " accent" : ""}`} x={mid} y={f.sy(it.more) - 4} textAnchor="middle">
                  {it.more}
                </text>
              </>
            )}
            <rect
              className={it.on ? "mth-bar is-on" : "mth-bar"}
              x={x}
              y={f.sy(it.value)}
              width={bw}
              height={base - f.sy(it.value)}
            />
            <text className={`n mth-in${it.on ? " is-on" : ""}`} x={mid} y={f.sy(it.value) + 13} textAnchor="middle">
              {it.value}
            </text>
            <text className={it.on || it.moreOn ? "accent" : "ink"} x={mid} y={base + 14} textAnchor="middle">
              {it.name}
            </text>
            {it.note && (
              <text className="n" x={mid} y={base + 29} textAnchor="middle">
                {it.note}
              </text>
            )}
          </g>
        );
      })}
      {line != null && (
        <g>
          <line className="mth-here" x1={f.l} x2={W - f.r} y1={f.sy(line)} y2={f.sy(line)} />
          <text className="accent halo" x={f.l + 4} y={f.sy(line) - 5}>
            this one: {line}
          </text>
        </g>
      )}
      <line className="axis" x1={f.l} x2={W - f.r} y1={base} y2={base} />
    </svg>
  );
}

/** One benchmark's models along 0 to 100, the top quarter in colour: what "headroom" looks at. */
export function Headroom({ b }: { b: Bench }) {
  const scores = b.scores ?? [],
    cut = Math.floor(scores.length * 0.75),
    top = scores.slice(cut),
    mean = top.reduce((a, c) => a + c, 0) / Math.max(1, top.length);
  const f = frame(W, 96, [0, 100], [0, 1], { l: 8, r: 12, t: 24, b: 22 }),
    base = 96 - f.b,
    score = b.factors.find((x) => x.id === "saturation")!.score;
  const roomy = f.sx(100) - f.sx(mean) > 58;
  return (
    <figure className="mth-room">
      <figcaption>
        <b>{b.name}</b>
        <span className="num">{score}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} 96`}
        role="img"
        aria-label={`${scores.length} models on ${b.name}. The top quarter averages ${Math.round(mean)} of 100. Headroom scores ${score}.`}
      >
        <line className="axis" x1={f.l} x2={W - f.r} y1={base} y2={base} />
        {[0, 25, 50, 75, 100].map((v) => (
          <text key={v} className="n" x={f.sx(v)} y={base + 15} textAnchor="middle">
            {v}
          </text>
        ))}
        {scores.map((v, i) => (
          <circle
            key={i}
            className={i >= cut ? "d0" : "mth-pt"}
            cx={f.sx(v).toFixed(1)}
            cy={(base - 6 - (((i * 7) % 19) / 19) * 30).toFixed(1)}
            r={2.2}
          />
        ))}
        <path className="mth-here" fill="none" d={`M${f.sx(mean)} ${base}V16H${f.sx(100)}V${base}`} />
        <text
          className="accent"
          x={roomy ? (f.sx(mean) + f.sx(100)) / 2 : f.sx(mean) - 6}
          y={roomy ? 12 : 19}
          textAnchor={roomy ? "middle" : "end"}
        >
          room left
        </text>
      </svg>
    </figure>
  );
}

const pretty = (t: Bench["testSet"]) =>
  ({ private: "Private", partial: "Partly", public: "Public", unknown: "Unknown" })[t];

/** One part's rule drawn, with every benchmark's input along it, and `b` marked when given. */
export function RuleFigure({ id, rules, b }: { id: Part["id"]; rules: RuleData; b?: Bench }) {
  const factor = b?.factors.find((f) => f.id === id);
  const curve = RULES[id];
  let body;
  if (curve)
    body = (
      <CurveRule
        id={id}
        rule={curve}
        values={rules[id as "recency"]}
        mark={factor?.x != null ? { x: factor.x, score: factor.score } : undefined}
      />
    );
  else if (id === "testSet")
    body = (
      <Bars
        label="Test set scores: public 30, unknown 50, partly private 70, private 100. Sets replaced on a schedule: public 65, partly private 85."
        items={(
          [
            ["public", 30, 65],
            ["unknown", 50, undefined],
            ["partial", 70, 85],
            ["private", 100, undefined],
          ] as const
        ).map(([t, value, more]) => ({
          name: pretty(t),
          value,
          more,
          on: b?.testSet === t && !(b.refreshed && more),
          moreOn: b?.testSet === t && !!b.refreshed && !!more,
          note: `${rules.testSet[t]}`,
        }))}
      />
    );
  else if (id === "objectivity")
    body = (
      <Bars
        label="Grading scores for votes 40, one person 50, a panel of people 55, model judges 60, mixed methods 70, exact answers and tests 85."
        line={factor?.score}
        items={[
          { name: "Votes", value: 40 },
          { name: "1 person", value: 50 },
          { name: "Panel", value: 55 },
          { name: "Model", value: 60 },
          { name: "Mixed", value: 70 },
          { name: "Tests", value: 85 },
        ]}
      />
    );
  else
    return (
      <div className="mfig mth-rule">
        {b ? (
          b.scores ? (
            <Headroom b={b} />
          ) : (
            <p className="mth-note">{factor?.detail}</p>
          )
        ) : (
          <>
            {rules.headroom.full && <Headroom b={rules.headroom.full} />}
            {rules.headroom.open && <Headroom b={rules.headroom.open} />}
          </>
        )}
      </div>
    );
  return (
    <div className="mfig mth-rule">
      {body}
      {id === "testSet" && (
        <p className="mth-note">Dashed: replaced on a schedule. Numbers under each: benchmarks of that kind.</p>
      )}
    </div>
  );
}

/** A part's rule at a glance, the size of a line of text. */
export function RuleSpark({ id }: { id: Part["id"] }) {
  const curve = RULES[id];
  if (curve) {
    const f = frame(64, 24, curve.x, [0, 100], { l: 1, r: 1, t: 3, b: 3 }),
      sc = curve.scale ?? ((v: number) => v);
    return (
      <svg className="mth-spark" viewBox="0 0 64 24" aria-hidden="true">
        <path
          d={curve.line.map(([x, y], i) => `${i ? "L" : "M"}${f.sx(sc(x)).toFixed(1)} ${f.sy(y).toFixed(1)}`).join("")}
        />
      </svg>
    );
  }
  if (id === "saturation")
    return (
      <svg className="mth-spark" viewBox="0 0 64 24" aria-hidden="true">
        <path d="M1 20H63" />
        {[4, 9, 15, 19, 24, 31, 35, 41].map((x, i) => (
          <circle key={x} cx={x} cy={15 - (i % 3) * 3} r={1.7} />
        ))}
        <path d="M41 6H63" strokeDasharray="2 2" />
      </svg>
    );
  const bars = id === "testSet" ? [30, 50, 70, 100] : [40, 50, 55, 60, 70, 85];
  return (
    <svg className="mth-spark mth-spark-bars" viewBox="0 0 64 24" aria-hidden="true">
      {bars.map((v, i) => (
        <rect
          key={v}
          x={2 + i * (60 / bars.length)}
          width={60 / bars.length - 3}
          y={22 - (v / 100) * 20}
          height={(v / 100) * 20}
        />
      ))}
    </svg>
  );
}

/* ---------- quality, recommended, cost, speed, columns ---------- */

const SHADES = [100, 72, 48, 86, 62, 40, 76, 54];
export const shade = (i: number) => `color-mix(in srgb, var(--indigo-fill) ${SHADES[i % SHADES.length]}%, var(--bone))`;

/** The eight weights as one bar. */
export function WeightBar({ parts }: { parts: Part[] }) {
  return (
    <div
      className="mth-weights"
      role="img"
      aria-label={`Weights: ${parts.map((p) => `${p.name} ${Math.round(p.weight * 100)}%`).join(", ")}.`}
    >
      {parts.map((p, i) => (
        <span
          key={p.id}
          className={SHADES[i % SHADES.length] >= 70 ? "is-deep" : undefined}
          style={{ flexGrow: p.weight, background: shade(i) }}
          title={`${p.name} ${Math.round(p.weight * 100)}%`}
        >
          <b>{Math.round(p.weight * 100)}%</b>
        </span>
      ))}
    </div>
  );
}

/** One benchmark's quality as the sum it is: each part's points end to end, then the adjustments. */
export function QualityBuild({ b, parts }: { b: Bench; parts: Part[] }) {
  const plus = b.adjustments.filter((a) => a.points > 0).reduce((t, a) => t + a.points, 0),
    minus = -b.adjustments.filter((a) => a.points < 0).reduce((t, a) => t + a.points, 0);
  const raw = b.factors.reduce((t, f) => t + f.points, 0),
    span = Math.max(100, raw + plus);
  return (
    <div className="mth-build">
      <div
        className="mth-build-bar"
        role="img"
        aria-label={`${b.name}: eight weighted parts make ${b.base}, after adjustments ${b.score} of 100.`}
      >
        {b.factors.map((f, i) => (
          <i
            key={f.id}
            style={{ width: `${(f.points / span) * 100}%`, background: shade(i) }}
            title={`${parts[i]?.name}: ${f.points}`}
          />
        ))}
        {plus > 0 && (
          <i className="mth-plus" style={{ width: `${(plus / span) * 100}%` }} title={`Adjustments +${plus}`} />
        )}
        {minus > 0 && (
          <u
            style={{
              left: `${(Math.max(0, raw + plus - minus) / span) * 100}%`,
              width: `${(Math.min(minus, raw + plus) / span) * 100}%`,
            }}
            title={`Adjustments −${minus}`}
          />
        )}
        <s style={{ left: `${Math.min(100, (b.score / span) * 100)}%` }} />
      </div>
      <ul className="mth-sum">
        {b.factors.map((f, i) => (
          <li key={f.id}>
            <i style={{ background: shade(i) }} />
            <span>
              {parts[i]?.name}
              <em>{f.summary}</em>
            </span>
            <span className="num mth-calc">
              {f.score} × {Math.round((parts[i]?.weight ?? 0) * 100)}%
            </span>
            <span className="num">{f.points.toFixed(1)}</span>
          </li>
        ))}
        <li className="mth-total">
          <i />
          <span>The eight parts</span>
          <span />
          <span className="num">{b.base}</span>
        </li>
        {b.adjustments.map((a) => (
          <li key={a.label}>
            <i className={a.points > 0 ? "mth-plus" : "mth-minus"} />
            <span>{a.label}</span>
            <span />
            <span className="num">{signed(a.points)}</span>
          </li>
        ))}
        <li className="mth-total mth-final">
          <i />
          <span>Quality, kept within 0 to 100</span>
          <span />
          <span className="num">{b.score}</span>
        </li>
      </ul>
    </div>
  );
}

export function Adjustments({ d }: { d: BenchData }) {
  return (
    <ul className="mth-adjust">
      {adjustments(d).map((a, i) => (
        <li key={i}>
          <b className={`num ${a.points > 0 ? "mth-up" : "mth-down"}`}>{signed(a.points)}</b>
          <div>
            <p>
              {a.text}
              {a.names.length ? "" : "."}
            </p>
            {a.names.length > 0 && (
              <Fold title={`${a.names.length} benchmarks`}>
                <p>{a.names.join(", ")}.</p>
              </Fold>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Quality's lift from pages that use the benchmark and from its stars: each doubling of either adds the same. */
export function LiftCurve({ page, star }: { page: number; star: number }) {
  const f = frame(W, 170, [0, 32], [0, page * 5.5], { l: 30, r: 46, t: 22, b: 36 }),
    at = (lift: number) => (n: number) => lift * Math.log2(1 + n),
    base = 170 - f.b;
  return (
    <div className="mfig mth-rule">
      <svg
        viewBox={`0 0 ${W} 170`}
        role="img"
        aria-label={`Points added by pages using a benchmark: one page ${page}, three ${page * 2}, seven ${page * 3}, fifteen ${page * 4}, thirty-one ${page * 5}. Stars add the same way at ${star} a doubling.`}
      >
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <g key={k}>
            <line className="gridline" x1={f.l} x2={W - f.r} y1={f.sy(k * page)} y2={f.sy(k * page)} />
            <text className="n" x={f.l - 5} y={f.sy(k * page) + 3.5} textAnchor="end">
              +{k * page}
            </text>
          </g>
        ))}
        <line className="axis" x1={f.l} x2={W - f.r} y1={base} y2={base} />
        {[0, 1, 3, 7, 15, 31].map((n) => (
          <g key={n}>
            {n !== 1 && (
              <text className="n" x={f.sx(n)} y={base + 15} textAnchor="middle">
                {n}
              </text>
            )}
            {n > 0 && (
              <>
                <circle className="mth-pt-ink" cx={f.sx(n)} cy={f.sy(at(page)(n))} r={3} />
                <circle className="mth-pt-ink" cx={f.sx(n)} cy={f.sy(at(star)(n))} r={2.4} />
              </>
            )}
          </g>
        ))}
        <path className="curve c0" d={f.line(at(page))} />
        <path className="curve c1" d={f.line(at(star))} />
        <text className="ink" x={W - f.r + 6} y={f.sy(at(page)(32)) + 4}>
          pages
        </text>
        <text className="ink" x={W - f.r + 6} y={f.sy(at(star)(32)) + 4}>
          stars
        </text>
        <text x={f.l} y={11}>
          Points added
        </text>
        <text x={(f.l + W - f.r) / 2} y={170 - 5} textAnchor="middle">
          Pages that give it weight, or stars
        </text>
      </svg>
    </div>
  );
}

export const money = (v: number) =>
  v === 0 ? "$0" : v >= 1 ? `$${v.toFixed(2)}` : v >= 0.1 ? `$${v.toFixed(2)}` : `$${v.toFixed(3)}`;
export const percent = (r: number) => `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;
export const minutes = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`);

/** What a model costs per task under a cost chart's two pricing settings. */
export function priceOf(c: CostExample, basis: "subscription" | "api", countFree: boolean) {
  if (basis === "api") return { value: c.api, how: "at API price", ratio: 1 };
  if (c.free && countFree) return { value: 0, how: "free today", ratio: 0 };
  const plan = c.free ? c.paid : { plan: c.plan, ratio: c.ratio, fee: c.fee };
  return plan
    ? {
        value: c.api * plan.ratio,
        how: `${percent(plan.ratio)} of API price on ${plan.plan}${plan.fee ? `, $${plan.fee} a month` : ""}`,
        ratio: plan.ratio,
      }
    : { value: c.api, how: "at API price, no plan", ratio: 1 };
}

export function CostRows({
  examples,
  basis,
  countFree,
  selected,
  onPick,
  colorOf,
}: {
  examples: CostExample[];
  basis: "subscription" | "api";
  countFree: boolean;
  selected: string;
  onPick: (id: string) => void;
  colorOf: (c: CostExample) => string | undefined;
}) {
  const most = Math.max(...examples.map((c) => c.api));
  return (
    <div className="mth-rows">
      {examples.map((c) => {
        const p = priceOf(c, basis, countFree);
        return (
          <button
            type="button"
            key={c.id}
            className="mth-row"
            aria-pressed={c.id === selected}
            onClick={() => onPick(c.id)}
          >
            <span className="mth-row-name">{c.name}</span>
            <span className="mth-pair" aria-hidden="true">
              <i style={{ width: `${(c.api / most) * 100}%` }} />
              <b
                style={{ width: `${(p.value / most) * 100}%`, background: colorOf(c) }}
                data-zero={p.value === 0 || undefined}
              />
            </span>
            <span className="num mth-row-num">
              {money(p.value)}
              <em>{money(c.api)}</em>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function TimeRows({
  examples,
  selected,
  onPick,
}: {
  examples: SpeedExample[];
  selected: string;
  onPick: (id: string) => void;
}) {
  const most = Math.max(...examples.map((c) => c.seconds));
  return (
    <div className="mth-rows">
      {examples.map((s) => (
        <button
          type="button"
          key={s.id}
          className="mth-row"
          aria-pressed={s.id === selected}
          onClick={() => onPick(s.id)}
        >
          <span className="mth-row-name">{s.name}</span>
          <span className="mth-single" aria-hidden="true">
            <b style={{ width: `${(s.seconds / most) * 100}%` }} />
          </span>
          <span className="num mth-row-num">{minutes(s.seconds)}</span>
        </button>
      ))}
    </div>
  );
}

export function TierRows({ tiers, price = true }: { tiers: Tier[]; price?: boolean }) {
  const most = Math.max(...tiers.map((t) => Math.max(t.speed, price ? t.price : 0)), 1);
  if (!tiers.length) return null;
  return (
    <div className="mth-tiers">
      <div className="mth-key">
        <span>
          <i className="mth-sq mth-speed" />
          Speed against standard
        </span>
        {price && (
          <span>
            <i className="mth-sq mth-price" />
            Price against standard
          </span>
        )}
      </div>
      {tiers.map((t) => (
        <div key={`${t.model} ${t.tier}`} className="mth-tier">
          <span className="mth-row-name">
            {t.model} {t.tier}
            <em>{t.source}</em>
          </span>
          <span className="mth-tier-bars">
            <span>
              <i className="mth-speed" style={{ width: `${(t.speed / most) * 100}%` }} />
              <b className="num">{t.speed.toFixed(1)}×</b>
            </span>
            {price && (
              <span>
                <i className="mth-price" style={{ width: `${(t.price / most) * 100}%` }} />
                <b className="num">{t.price}×</b>
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

/** One benchmark's directory columns, each with what it counts. */
export function ColumnsSample({ b, hasUses }: { b: Bench; hasUses: boolean }) {
  const value: Record<string, string | undefined> = {
    top: b.top?.value,
    models: `${b.models}`,
    mixes: hasUses ? `${b.uses}` : undefined,
  };
  return (
    <div className="mth-columns">
      <p className="mth-columns-of">{b.name}</p>
      <dl>
        {COLUMNS.list.map((c) => (
          <div key={c.id}>
            <dt>{c.name}</dt>
            <dd className="num">
              {value[c.id] ?? ""}
              {c.id === "top" && b.top && <em>{b.top.model}</em>}
            </dd>
            <dd>{c.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
