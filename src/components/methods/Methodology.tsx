/** The two methodology pages: every section opens on its figure; the explanation, limits and details wait closed underneath. */
import { AvgGlyph, EciGlyph, IrtGlyph, RuleFigure, RuleSpark, shade, WeightBar } from "./MethodFigures";
import * as S from "./MethodSections";
import { Fold, Folds, Head } from "./MethodShell";
import * as BT from "./bench-text";
import { AVG, ECI, INTRO, IRT, SAME_MODELS, SCALES, STAYS, TODAY, WHICH } from "./scoring-text";
import type { BenchData, ScoringData } from "./method-types";

export function ScoringArticle({ d }: { d: ScoringData }) {
  const { leader, star } = d;
  const three = [
    { id: "average", name: AVG.name, m: leader.average, glyph: <AvgGlyph model={leader} /> },
    { id: "irt", name: IRT.name, m: leader.irt, glyph: <IrtGlyph d={d} ability={leader.irt.ability} /> },
    { id: "eci", name: ECI.name, m: leader.eci, glyph: <EciGlyph d={d} theta={leader.eci.theta} /> },
  ];
  return (
    <article className="mth mth-a">
      <Head page="scoring" title="Scoring methods">
        <p className="mth-lead">{INTRO}</p>
        <nav className="mth-three" aria-label={`${leader.name} under each method`}>
          <h2>{leader.name} under each method</h2>
          {three.map((t) => (
            <a key={t.id} href={`#${t.id}`}>
              <span>
                <b>{t.name}</b>
                <em>{t.m.label}</em>
              </span>
              {t.glyph}
              <strong className="num">{t.m.score.toFixed(1)}</strong>
            </a>
          ))}
        </nav>
        <Folds>
          <Fold title="Which one rankings use, and what never changes">
            <p>{WHICH}</p>
            <p>{SAME_MODELS}</p>
          </Fold>
        </Folds>
      </Head>
      <section id="average" className="mth-sec">
        <h2>{AVG.name}</h2>
        <p>{AVG.lead}</p>
        <S.AverageFig model={leader} />
        <S.StepsFig />
        <S.AverageFolds />
      </section>
      {d.figures && (
        <section id="irt" className="mth-sec">
          <h2>{IRT.name}</h2>
          <p>{IRT.lead}</p>
          <S.IrtCurves d={d} />
          <S.IrtSteps d={d} model={star} />
          <S.IrtFolds />
        </section>
      )}
      {d.figures && (
        <section id="eci" className="mth-sec">
          <h2>{ECI.name}</h2>
          <p>{ECI.lead}</p>
          <S.EciCurves d={d} />
          <S.EciFolds d={d} />
        </section>
      )}
      {d.figures && (
        <section id="scales" className="mth-sec">
          <h2>{SCALES.name}</h2>
          <S.ScalesBody d={d} />
        </section>
      )}
      <section id="today" className="mth-sec">
        <h2>{TODAY.name}</h2>
        <S.TodayBody d={d} />
      </section>
      <section className="mth-sec">
        <h2>{STAYS.name}</h2>
        <S.StaysList />
      </section>
    </article>
  );
}

export function BenchArticle({ d }: { d: BenchData }) {
  return (
    <article className="mth mth-a">
      <Head page="benchmarks" title="How benchmark scores work">
        <p className="mth-lead">{BT.INTRO}</p>
      </Head>
      <section id="quality" className="mth-sec">
        <h2>{BT.QUALITY.name}</h2>
        <p>{BT.QUALITY.lead}</p>
        <WeightBar parts={d.parts} />
        <div className="mth-parts">
          {d.parts.map((p, i) => (
            <details key={p.id} className="mth-part">
              <summary className="disclosure">
                <i style={{ background: shade(i) }} />
                <span>
                  <b>{p.name}</b>
                  <em>{p.ask}</em>
                </span>
                <RuleSpark id={p.id} />
                <strong className="num">{Math.round(p.weight * 100)}%</strong>
              </summary>
              <div>
                <p>{p.how}</p>
                <RuleFigure id={p.id} rules={d.rules} />
              </div>
            </details>
          ))}
        </div>
        <p className="mth-note">{BT.QUALITY.parts}</p>
        <h3>Bonuses and penalties</h3>
        <S.AdjustBody d={d} />
        <h3>One benchmark, added up</h3>
        <S.AddedUp d={d} />
        <S.CaveatBody />
      </section>
      <section id="recommended" className="mth-sec">
        <h2>{BT.RECOMMENDED.name}</h2>
        <S.RecommendedBody d={d} />
      </section>
      <section id="cost" className="mth-sec">
        <h2>{BT.COST.name}</h2>
        <S.CostBody d={d} />
      </section>
      <section id="speed" className="mth-sec">
        <h2>{BT.SPEED.name}</h2>
        <S.SpeedBody d={d} />
      </section>
      <section className="mth-sec">
        <h2>{BT.COLUMNS.name}</h2>
        <S.ColumnsBody d={d} />
      </section>
    </article>
  );
}
