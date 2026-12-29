/** Each topic of both pages as its figure plus closed detail. */
import { AbilitySteps, AverageFigure, Both, CurveKey, CurvesFigure, Figure, StepsFigure } from "./ScoringFigures";
import { TwoScales } from "./TwoScales";
import { BuildPicker, CostFigure, TimeFigure } from "./MethodControls";
import { Adjustments, ColumnsSample, LiftCurve, RankPlot, ScoreTable, TierRows } from "./MethodFigures";
import { Fold, Folds } from "./MethodShell";
import * as BT from "./bench-text";
import { AVG, ECI, IRT, OpenLinks, SCALES, STAYS, Strong, TODAY } from "./scoring-text";
import type { BenchData, ScoringData, Traced } from "./method-types";

/* ---------- scoring ---------- */

export const AverageFig = ({ model }: { model: Traced }) =>
  model.average.parts ? (
    <Figure
      title={`${model.average.label} at ${model.average.score.toFixed(1)}, benchmark by benchmark`}
      note={AVG.figNote}
    >
      <AverageFigure parts={model.average.parts} score={model.average.score} />
    </Figure>
  ) : null;
export const StepsFig = () => (
  <Figure title={AVG.stepsTitle} note={AVG.stepsNote}>
    <Both draw={(w) => <StepsFigure w={w} />} />
  </Figure>
);
export const AverageFolds = () => (
  <Folds>
    <Fold title="How it works">
      <p>{AVG.how}</p>
      <p>{AVG.gaps}</p>
    </Fold>
    <Fold title="Limits">
      <p>{AVG.limits}</p>
    </Fold>
  </Folds>
);

export const IrtCurves = ({ d }: { d: ScoringData }) => (
  <Figure title={IRT.curvesTitle} note={IRT.curvesNote(d)}>
    <CurveKey
      curves={d.irtCurves}
      picked={d.picked}
      fmt={(v) => v.toFixed(2)}
      others={d.irtCurves.length - d.picked.length}
    />
    <Both
      draw={(w) => (
        <CurvesFigure
          w={w}
          curves={d.irtCurves}
          picked={d.picked}
          points={d.irtPoints}
          x={d.irtX}
          xTitle="Ability (0 is the middle of the models Priors tracks)"
          top={d.irtTop}
          label={`Fitted curves of score against ability for the ${d.irtCurves.length} benchmarks of the mix, with each model's score on three of them.`}
        />
      )}
    />
  </Figure>
);

export function IrtSteps({ d, model }: { d: ScoringData; model: Traced }) {
  const m = model.irt;
  return (
    <>
      <h3>{IRT.toScore}</h3>
      <p>{IRT.position(m.ability)}</p>
      <ol className="mth-ol">
        {IRT.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <Figure title={`${m.label}, step by step`} note={IRT.stepsNote(m.ability)}>
        <AbilitySteps
          rows={m.steps}
          ability={m.ability}
          x={[Math.min(d.irtX[0], m.ability - 0.5), Math.max(d.irtX[1], m.ability + 0.8)]}
          score={m.score}
          average={m.average}
        />
      </Figure>
    </>
  );
}
export const IrtFolds = () => (
  <Folds>
    <Fold title="How the fit works">
      <p>{IRT.fit}</p>
      <p>{IRT.weights}</p>
    </Fold>
    <Fold title="Why the score cannot leave 0 to 100">
      <p>{IRT.bounded}</p>
    </Fold>
    <Fold title="When it differs">
      <p>{IRT.differs}</p>
    </Fold>
    <Fold title="Limits">
      <p>{IRT.limits}</p>
    </Fold>
  </Folds>
);

export const EciCurves = ({ d }: { d: ScoringData }) => (
  <Figure title={ECI.curvesTitle} note={ECI.curvesNote(d)}>
    <CurveKey
      curves={d.eciCurves}
      picked={d.picked}
      fmt={(v) => v.toFixed(0)}
      others={d.eciCurves.length - d.picked.length}
    />
    <Both
      draw={(w) => (
        <CurvesFigure
          w={w}
          curves={d.eciCurves}
          picked={d.picked}
          points={d.eciPoints}
          x={d.eciX}
          xTitle="ECI-style score"
          fmtX={(v) => v.toFixed(0)}
          top={d.eciTop}
          rows={d.eciRows}
          label={`Fitted curves of score against ECI-style capability for the ${d.eciCurves.length} benchmarks of the mix, and the top ${d.eciRows.length} models with their likely ranges.`}
        />
      )}
    />
  </Figure>
);
export const EciFolds = ({ d }: { d: ScoringData }) => (
  <Folds>
    <Fold title="The model and its scale">
      <p>{ECI.model}</p>
    </Fold>
    <Fold title={ECI.differsFrom}>
      <p>{ECI.differsIntro(d)}</p>
      <ul className="mth-ul">
        {ECI.list.map(([k, v]) => (
          <li key={k}>
            <Strong>{k}.</Strong> {v}
          </li>
        ))}
      </ul>
    </Fold>
    <Fold title="When it differs">
      <p>{ECI.differs}</p>
    </Fold>
    <Fold title="Limits">
      <p>{ECI.limits}</p>
    </Fold>
  </Folds>
);

/** The two formulas for the IRT leader, as numbers. */
export function Worked({ d }: { d: ScoringData }) {
  return (
    <div className="mfig mth-bare">
      <div className="mfig-sum" data-worked>
        <div>
          <b>IRT ability</b>
          <span>
            {d.star.irt.label} sits at {d.star.irt.ability.toFixed(2)}. The curves read there, weighted:{" "}
            <code>{d.star.irt.score.toFixed(1)}</code>
          </span>
        </div>
        {d.starEci && (
          <div>
            <b>ECI-style</b>
            <span>
              Its own fit puts the same model at {d.starEci.theta.toFixed(3)}. On the line:{" "}
              <code>
                {d.line.shift.toFixed(2)} + {d.line.scale.toFixed(2)} × {d.starEci.theta.toFixed(3)} ={" "}
                {d.starEci.score.toFixed(1)}
              </code>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function ScalesBody({ d }: { d: ScoringData }) {
  return (
    <>
      <p>{SCALES.lead}</p>
      <div className="mth-versus">
        <p className="is-irt">
          <Strong>{SCALES.irt[0]}</Strong> {SCALES.irt[1]}
        </p>
        <p className="is-eci">
          <Strong>{SCALES.eci[0]}</Strong> {SCALES.eci[1]}
        </p>
      </div>
      <Figure title={SCALES.figTitle} note={SCALES.figNote}>
        <Both
          draw={(w) => (
            <TwoScales
              w={w}
              curves={d.irtCurves}
              irt={d.irtAll}
              eci={d.eciAll}
              scale={d.line.scale}
              shift={d.line.shift}
              x={[d.irtX[0], Math.ceil(d.ceiling * 10) / 10]}
            />
          )}
        />
      </Figure>
      <Folds>
        <Fold title={`${d.star.irt.label}, worked both ways`}>
          <Worked d={d} />
        </Fold>
        <Fold title="What that means for a ranking">
          <p>{SCALES.closing}</p>
        </Fold>
      </Folds>
    </>
  );
}

export function TodayBody({ d }: { d: ScoringData }) {
  return (
    <>
      <RankPlot models={d.models} />
      <Folds>
        <Fold title="Scores and likely ranges">
          <p>{TODAY.note(d)}</p>
          <ScoreTable d={d} />
        </Fold>
      </Folds>
      <OpenLinks d={d} />
    </>
  );
}
export const StaysList = () => (
  <ul className="mth-ul">
    {STAYS.list.map((s) => (
      <li key={s}>{s}</li>
    ))}
  </ul>
);

/* ---------- benchmark scores ---------- */

export const AdjustBody = ({ d }: { d: BenchData }) => (
  <>
    <p>{BT.QUALITY.adjust}</p>
    <Adjustments d={d} />
    <Folds>
      <Fold title="Turning the adjustments off">
        <p>{BT.QUALITY.toggle}</p>
      </Fold>
    </Folds>
  </>
);
export const CaveatBody = () => (
  <>
    <p>{BT.QUALITY.caveat}</p>
    <Folds>
      <Fold title="Where the facts come from">
        <p>{BT.QUALITY.researched}</p>
        <p>{BT.QUALITY.guides}</p>
      </Fold>
    </Folds>
  </>
);
export const AddedUp = ({ d }: { d: BenchData }) => <BuildPicker list={d.list} parts={d.parts} />;
export const RecommendedBody = ({ d }: { d: BenchData }) => (
  <>
    <p>{BT.RECOMMENDED.lead}</p>
    <LiftCurve page={d.useLift} star={d.starLift} />
    <p className="num mth-formula">{BT.RECOMMENDED.formula(d.useLift, d.starLift)}</p>
    <p>{BT.RECOMMENDED.example(d.useLift, d.starLift)}</p>
  </>
);
export const CostBody = ({ d }: { d: BenchData }) => (
  <>
    <p>
      {BT.COST.lead} {BT.COST.priced}
    </p>
    <CostFigure examples={d.cost} />
    <Folds>
      <Fold title="Which plan each model uses">
        <p>{BT.COST.plan}</p>
      </Fold>
      <Fold title="API prices and free tiers">
        <p>{BT.COST.api}</p>
        <p>{BT.COST.free}</p>
      </Fold>
      <Fold title="Speed tiers and what they cost">
        <p>{BT.COST.tiers}</p>
        <TierRows tiers={d.tiers} />
      </Fold>
    </Folds>
  </>
);
export const SpeedBody = ({ d }: { d: BenchData }) => (
  <>
    <p>{BT.SPEED.time}</p>
    <TimeFigure examples={d.speed} />
    <Folds>
      <Fold title="What output speed covers">
        <p>{BT.SPEED.output}</p>
        <BT.TheirMethod />
      </Fold>
      <Fold title="How a speed tier is measured">
        <p>{BT.SPEED.tiers}</p>
        <TierRows tiers={d.tiers} price={false} />
      </Fold>
    </Folds>
  </>
);
export const exampleBench = (d: BenchData) => d.list.find((b) => b.id === "aa-hle-diamond") ?? d.list[0];
export const ColumnsBody = ({ d }: { d: BenchData }) => {
  const b = exampleBench(d);
  return b ? <ColumnsSample b={b} hasUses={d.hasUses} /> : null;
};
