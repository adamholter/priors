import { baseModelId } from "@/data/speed-tiers";

/** A base-model row also previews its speed tiers. A tier row previews only that tier. */
export const spotlights = (row: string, model: string) => row === model || row === baseModelId(model);

export function spotlightLines<T extends { x: number; p: { x: number; r: { model: { id: string } } } }>(dots: T[]) {
  const groups = new Map<string, T[]>();
  for (const d of dots) {
    const id = d.p.r.model.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(d);
  }
  return [...groups.values()].filter((line) => line.length > 1).map((line) => line.sort((a, b) => a.p.x - b.p.x));
}

/** The part of the name layer that needs extra coverage when a label crosses a plot edge. */
export function marginLabel(
  x: number,
  y: number,
  width: number,
  height: number,
  left: number,
  top: number,
  bottom: number,
) {
  const box = { x: x - 3, y: y - 3, width: width + 6, height: height + 6 };
  return box.x < left || box.y < top || box.y + box.height > bottom ? box : undefined;
}
