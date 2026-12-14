import type { Model } from "@/data/types";

/** Only redirect a missing model slug if it spells one known ID or display name, allowing punctuation differences. */
export function modelAlias(models: Pick<Model, "id" | "name">[], slug: string): string | undefined {
  const key = (s: string) => s.toLowerCase().replace(/([a-z])(\d)/g, "$1-$2").replace(/[. _-]+/g, "-");
  if (!/[a-z0-9]/i.test(slug) || models.some((m) => m.id === slug)) return;
  const keys = new Set([key(slug), key(slug.replace(/^aa-/, ""))]);
  const hits = models.filter((m) => keys.has(key(m.id)) || keys.has(key(m.name)));
  if (hits.length === 1) return hits[0].id;
}
