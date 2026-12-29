import type { Lab, Model, Snapshot } from "@/data/types";
import type { IndexResult } from "@/engine";
import type { HighlightModel } from "./highlight";

/**
 * The models a settings menu and the star picker list: the ranked ones first, in rank order, then the rest of the pool, then the ones
 * someone hid, so a hidden model can be ticked again.
 */
export function pickerModels(
  snapshot: Snapshot,
  result: Pick<IndexResult, "ranked" | "candidateModelIds">,
  hidden: string[] | undefined,
  colorOf: (lab: Lab) => string | undefined,
): HighlightModel[] {
  const labs = new Map(snapshot.labs.map((lab) => [lab.id, { name: lab.name, color: colorOf(lab) }]));
  const listed = new Map<string, HighlightModel>();
  const add = (model: Model | undefined) => {
    if (!model || listed.has(model.id)) return;
    const lab = labs.get(model.labId);
    listed.set(model.id, {
      id: model.id,
      name: model.name,
      color: lab?.color,
      open: model.openWeights,
      lab: lab?.name,
      labId: model.labId,
    });
  };
  for (const r of result.ranked) add(r.model);
  for (const id of [...result.candidateModelIds, ...(hidden ?? [])])
    if (!listed.has(id)) add(snapshot.models.find((m) => m.id === id));
  return [...listed.values()];
}
