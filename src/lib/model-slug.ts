import type { Model } from "@/data/types";

// Old PingPong pages with one unambiguous destination. Bare "llama-31" mixed several releases.
const pingPongIds = new Map([
  ["gpt-45", "gpt-4.5"],
  ["qwen-25-72b", "qwen-2.5-72b"],
  ["llama-31-405b", "llama-3.1-405b"],
  ["llama-31-70b", "llama-3.1-70b"],
  ["llama-33-70b", "llama-3.3-70b"],
]);

/**
 * Only redirect a missing model slug if it spells one known ID or display name, allowing punctuation differences. Failing that, a name
 * the boards used for exactly one model: an id Priors used for a while stays among its aliases (`gemini-helium`, Google's own id for Gemini 4 Helium).
 */
export function modelAlias(
  models: (Pick<Model, "id" | "name"> & { aliases?: string[] })[],
  slug: string,
): string | undefined {
  const key = (s: string) =>
    s
      .toLowerCase()
      .replace(/([a-z])(\d)/g, "$1-$2")
      .replace(/[. _-]+/g, "-");
  if (!/[a-z0-9]/i.test(slug) || models.some((m) => m.id === slug)) return;
  // Artificial Analysis removed the date suffix on the same model record (18721247).
  if (slug === "aa-k-exaone-2-0-0803" && models.some((m) => m.id === "aa-k-exaone-2-0")) return "aa-k-exaone-2-0";
  const keys = new Set([key(slug), key(slug.replace(/^aa-/, ""))]);
  // Artificial Analysis rows carry an "aa-" id prefix that a hand-typed address leaves off (muse-glimmer-1.5).
  const hits = models.filter(
    (m) => keys.has(key(m.id)) || keys.has(key(m.id.replace(/^aa-/, ""))) || keys.has(key(m.name)),
  );
  if (hits.length === 1) return hits[0].id;
  if (hits.length) return;
  const id = pingPongIds.get(slug);
  if (id && models.some((m) => m.id === id)) return id;
  const former = models.filter((m) => m.aliases?.some((a) => keys.has(key(a))));
  if (former.length === 1) return former[0].id;
}
