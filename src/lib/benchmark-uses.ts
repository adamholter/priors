/** How many pages give each benchmark weight, a page counting once. Pairs, since a Convex object holds at most 1,024 keys. */
export function countUses(pages: { indices: { weights: Record<string, number> }[] }[]): [string, number][] {
  const uses = new Map<string, number>();
  for (const p of pages)
    for (const id of new Set(
      p.indices.flatMap((i) =>
        Object.entries(i.weights)
          .filter(([, w]) => w > 0)
          .map(([k]) => k),
      ),
    ))
      uses.set(id, (uses.get(id) ?? 0) + 1);
  return [...uses];
}
