/** The surface `/3d` opens on for a visitor with no ranking: the default index's models on the default measures, worked out by the server so the page need not wait for the dataset. */
import type { Lab, Snapshot } from "@/data/types";
import type { RankedVariant } from "@/engine";
import { effectiveBasis } from "@/data/subscription";
import { hasSubscriptionPrices } from "@/data/task-metrics";
import { formulaInputs, type FormulaInputs } from "@/lib/metrics";
import { metaFor, plotRows, type Tri } from "@/lib/three-d";
import { choiceFromPreset, rankSide, type Choice } from "../compare/choice";

export interface Option { name: string; label: string }
/** Cost across, score up, time back, which reads like the site's own score and cost charts. */
export const DEFAULT_AXES: Tri<string> = ["cost", "score", "time"];
const MIN_ROWS = 8;

/** The measures enough of these models have, as the axis lists name them. */
export function measureOptions(snapshot: Snapshot, side: ReturnType<typeof rankSide>, inputs: FormulaInputs): Option[] {
  const { variables, of } = inputs.get(), subscription = effectiveBasis(side.result.config.costBasis, hasSubscriptionPrices(snapshot)) === "subscription";
  return variables.filter((v) => metaFor(v.name) && side.result.ranked.filter((r) => of(r)[v.name] != null).length >= MIN_ROWS).map((v) => ({ name: v.name, label: v.name === "cost" && subscription ? "Subscription cost per task ($)" : v.label }));
}

type Row = Pick<RankedVariant, "score" | "scoreEstimate" | "speedTier"> & { model: Pick<RankedVariant["model"], "id" | "name" | "labId">; variant: Pick<RankedVariant["variant"], "id" | "effort" | "sourceModel"> };
export interface FieldStart { choice: Choice; options: Option[]; rows: { r: Row; raw: Tri<number> }[]; labs: Lab[] }

const starts = new WeakMap<Snapshot, FieldStart>();
export function fieldStart(snapshot: Snapshot): FieldStart | undefined {
  const made = starts.get(snapshot);
  if (made) return made;
  const choice = choiceFromPreset(snapshot, "aa");
  if (!choice) return undefined;
  const side = rankSide(snapshot, choice), inputs = formulaInputs(snapshot, side.result.ranked, side.result.timeSource), options = measureOptions(snapshot, side, inputs);
  if (!DEFAULT_AXES.every((a) => options.some((o) => o.name === a))) return undefined;
  const rows = plotRows(side.result.ranked, inputs, DEFAULT_AXES).map(({ r, raw }) => ({ raw, r: {
    score: r.score, scoreEstimate: r.scoreEstimate, speedTier: r.speedTier, model: { id: r.model.id, name: r.model.name, labId: r.model.labId }, variant: { id: r.variant.id, effort: r.variant.effort, sourceModel: r.variant.sourceModel },
  } })), used = new Set(rows.map((x) => x.r.model.labId));
  const start = { choice, options, rows, labs: snapshot.labs.filter((l) => used.has(l.id)) };
  starts.set(snapshot, start);
  return start;
}

/** What `buildField` reads, from the server's rows. */
export const startInputs = (start: FieldStart): { ranked: RankedVariant[]; inputs: FormulaInputs } => {
  const raw = new Map(start.rows.map((x) => [x.r.variant.id, Object.fromEntries(DEFAULT_AXES.map((a, i) => [a, x.raw[i]]))]));
  return { ranked: start.rows.map((x) => x.r as RankedVariant), inputs: { get: () => ({ variables: start.options, of: (r) => raw.get(r.variant.id) ?? {} }) } };
};
