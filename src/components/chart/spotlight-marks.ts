import { baseModelId } from "@/data/speed-tiers";

/** A base-model row also previews its speed tiers. A tier row previews only that tier. */
export const spotlights = (row: string, model: string) => row === model || row === baseModelId(model);

export function spotlightLines<T extends { x: number; p: { x: number; r: { model: { id: string } } } }>(dots: T[]) {
  const groups = new Map<string, T[]>();
  for (const d of dots) { const id = d.p.r.model.id; if (!groups.has(id)) groups.set(id, []); groups.get(id)!.push(d); }
  return [...groups.values()].filter((line) => line.length > 1).map((line) => line.sort((a, b) => a.p.x - b.p.x));
}
