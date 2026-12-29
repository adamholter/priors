/** The words of `/methods/scoring`, cut into the pieces the page places and folds away. A "Limits" or "When it differs" lead is the heading of the fold that holds it. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { ScoringData } from "./method-types";

export const Strong = ({ children }: { children: ReactNode }) => <b className="font-medium text-ink">{children}</b>;

export const INTRO =
  "A mix is a set of benchmarks with weights. A scoring method turns a model’s results on that mix into one number. Priors has three.";
export const WHICH =
  "The weighted average is the default and what every ranking uses unless you change it under Calculation settings in the mix editor. A ranking that uses another method says so beside its scores.";
export const SAME_MODELS =
  "All three rank the same models. Whether a model has enough measured data to be ranked is decided first, by the same rules, so switching method never adds or removes a model.";

export const AVG = {
  name: "Weighted average",
  lead: "Each benchmark’s score, on a 0 to 100 scale, times its weight, added up.",
  how: "Percent scores are used as published. A benchmark at 15% contributes 15% of the score.",
  gaps: "When a model has no result on a benchmark, the gap is filled with an estimate from similar models, so a model is not rewarded for skipping its weakest benchmarks.",
  limits:
    "It treats a point on an easy benchmark and a point on a hard one as the same thing. Going from 90 to 95 on a nearly solved benchmark counts as much as going from 10 to 15 on one almost nobody can do. And the filled gaps are guesses that look as exact as measurements.",
  figNote:
    "A track is as long as the benchmark's weight and filled to the model's score. The filled lengths add up to the index score.",
  stepsTitle: "The same five points, three sizes of step",
  stepsNote:
    "Scores on a benchmark follow an S-shaped curve as models get more able. Five points in the middle of the curve take the least ability. Five points near the floor take 2.3 times as much, and five near the ceiling 3.7 times. The weighted average counts all three the same.",
};

export const IRT = {
  name: "IRT ability",
  lead: "Item response theory comes from exam scoring. It assumes each model has one underlying ability and each benchmark has a difficulty and a steepness: how much ability it takes to score halfway, and how quickly scores rise past that point.",
  fit: "Priors works out those two numbers for every benchmark from all the models that took it, then finds the ability that best explains a model’s results on your mix.",
  curvesTitle: "Each benchmark gets a curve",
  curvesNote: (d: ScoringData) =>
    `The General frontier mix, fitted on ${d.date} to ${d.irtCount} models. A dot is one model's score on the benchmark of that colour, placed at the model's ability. Where a curve crosses halfway is the benchmark's difficulty, and how fast it climbs is its steepness.`,
  toScore: "How an ability becomes a 0 to 100 score",
  position: (ability: number) =>
    `An ability is a position along the bottom of that chart: a number like ${ability.toFixed(2)}, with no top or bottom of its own. Priors does not stretch or rescale it onto 0 to 100. It turns it back into benchmark scores, in two steps.`,
  steps: [
    "Read every benchmark’s curve at the model’s ability. That gives the score the curve expects from a model that able.",
    "Average those expected scores with your weights. This is the same sum the weighted average does, on expected scores instead of real ones.",
  ],
  stepsNote: (ability: number) =>
    `Its fitted ability is ${ability.toFixed(2)}. Each small chart is one benchmark's curve from the chart above. The dot is where the curve is read, and the ring is the score the model really got.`,
  bounded:
    "That is why the score cannot leave 0 to 100. Every reading is a benchmark score, so it lies between 0 and 100, and an average of them does too. A score of 100 would mean the curves expect full marks on every benchmark in the mix. It is also why the score reads like the default one: it is the same weighted average, with each real score replaced by what the model’s ability predicts. The likely range is converted the same way, by reading the curves at both ends of the ability’s range.",
  weights:
    "Your weights also decide how the ability itself is found. A benchmark’s weight is its share of the pull on ability, so a steep benchmark does not pull harder than its weight says.",
  differs:
    "A model that does well on hard benchmarks and loses a few points on easy ones moves up. A model whose average is carried by one unusual result moves down, because one ability cannot explain an outlier. Nothing is filled in: a benchmark a model never ran is left to its curve.",
  limits:
    "One ability per model is a simplification, so a model that is strong at one kind of task and weak at another is described less well. The ability starts from how the model does across every benchmark Priors has, not only your mix, so on a mix of one or two benchmarks it follows them less closely than the average does. Each score has a likely range, and the ranges of neighbouring models usually overlap.",
};

export const ECI = {
  name: "ECI-style",
  lead: (
    <>
      Epoch AI publishes the{" "}
      <a href="https://epoch.ai/benchmarks/eci" target="_blank" rel="noreferrer" className="text-indigo underline">
        Epoch Capabilities Index
      </a>
      : one capability number per model, fitted across many benchmarks at once.
    </>
  ),
  model: (
    <>
      Each benchmark gets a difficulty and a slope, each model a capability, and a model&rsquo;s expected score on a
      benchmark is sigmoid(slope &times; (capability &minus; difficulty)). Capabilities are then rescaled in a straight
      line onto a scale with no upper limit.
    </>
  ),
  curvesTitle: "The same curves on an open scale",
  curvesNote: (d: ScoringData) => (
    <>
      The same mix under the ECI-style fit, on {d.date}. Capability and difficulty share one axis
      {d.far ? (
        <>
          : {d.far.name} crosses halfway at {d.far.difficulty.toFixed(0)}, past every model today
        </>
      ) : null}
      .
      {d.eciRows.some((r) => r.other != null)
        ? " A ring is Epoch's own ECI for the same model, where Epoch has scored it."
        : ""}
    </>
  ),
  differsFrom: "How it differs from Epoch’s index",
  differsIntro: (d: ScoringData) => (
    <>
      This method runs the same kind of fit on the benchmarks in your mix. It is not Epoch&rsquo;s index
      {d.epoch ? (
        <>
          , which Priors also carries, unchanged, as the benchmark{" "}
          <Link href={`/benchmarks/${d.epoch.id}`} className="text-indigo underline">
            {d.epoch.name}
          </Link>
        </>
      ) : null}
      . It differs in these ways:
    </>
  ),
  list: [
    [
      "Benchmarks",
      "Epoch fits over 50 benchmarks it chose. This uses only the ones in your mix, including Elo ratings converted to 0 to 100, which Epoch leaves out.",
    ],
    [
      "Weights",
      "Epoch has none. Here a benchmark’s errors count in proportion to its weight, so a benchmark at 20% pulls twice as hard on capability as one at 10%.",
    ],
    [
      "Fit",
      "Since November 4, 2026 Epoch samples a Bayesian version of the model, which takes minutes. This uses the method Epoch used until then, least squares with a small penalty on every parameter, because it has to run while you drag a slider.",
    ],
    [
      "Scale",
      "Epoch pins Claude 3.5 Sonnet at 130 and GPT-5 at 150. Neither has results on today’s benchmarks, so the scale here is lined up with Epoch’s published scores instead: over the models both score, the average and the spread are made to match. If a ranking has fewer than five such models, the middle model reads 150.",
    ],
    [
      "Which models",
      "Epoch scores a model with at least four benchmark results in the middle of the range. Priors keeps its own coverage rule, the same one the other methods use.",
    ],
    [
      "Ranges",
      "Epoch reports 90% intervals from its samples. Priors shows a 95% range worked out from how well the fit explains each model’s scores.",
    ],
  ],
  differs:
    "In the same direction as IRT ability: results on hard benchmarks count for more than the same number of points on easy ones. Unlike IRT it uses your mix alone, and it reports capability itself, so the numbers are not 0 to 100.",
  limits:
    "Epoch says of its own index that a score means little by itself and is for comparing models. That holds here too. A model with scores near zero on everything gets a very low number with a very wide range. With one benchmark in the mix it can only repeat that benchmark’s order.",
};

export const SCALES = {
  name: "Why one stops at 100 and the other does not",
  lead: "Both methods begin the same way: a fit that places every model at a position on one axis. They differ in what they report from that position.",
  irt: [
    "IRT ability reports a predicted score.",
    "It reads the benchmark curves at the model’s position and averages them. Every curve flattens as it nears 100, so the score does too.",
  ],
  eci: [
    "ECI-style reports the position itself.",
    "It puts the position through a straight line onto Epoch’s scale. A straight line never flattens, so the score has no ceiling.",
  ],
  figTitle: "Move a model up the axis",
  figNote:
    "Top: the score the curves expect on this mix at each position, which is what IRT ability reports. Bottom: the straight line ECI-style uses. Drag to the right. The top reading closes in on 100 while the bottom one keeps climbing at the same rate.",
  closing:
    "So the same gap between two strong models shows in full on the ECI-style scale and shrinks on the IRT ability scale as the mix gets closer to solved. Neither is more correct. A 0 to 100 score says how much of this mix a model is expected to get. An open scale keeps separating models after that, though with wider ranges, because a nearly solved benchmark says little about how much further a model could go.",
};

export const TODAY = {
  name: "The same mix, three ways",
  note: (d: ScoringData) =>
    `The top ${d.topN} on the General frontier mix as of ${d.date}, each model at its best reasoning effort, with its likely range underneath.`,
};
export const OpenLinks = ({ d }: { d: ScoringData }) => (
  <p>
    Open this mix with{" "}
    <Link href={d.open.irt as "/"} className="text-indigo underline">
      IRT ability
    </Link>{" "}
    or{" "}
    <Link href={d.open.eci as "/"} className="text-indigo underline">
      ECI-style
    </Link>{" "}
    scores.
  </p>
);

export const STAYS = {
  name: "What stays the same",
  list: [
    "Benchmark scores are used as published under every method.",
    "Cost, speed and time per task do not depend on the method.",
    "Rankings through time always use the weighted average, so one day compares with the next.",
    "The method travels with the ranking: in its link, on a saved page and on its share card.",
  ],
};
