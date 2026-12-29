/** The model page's tabs, shared by the server (`?tab=`) and the page. */
export const MODEL_TABS = [
  ["overview", "Overview"],
  ["benchmarks", "Benchmarks"],
  ["effort", "Effort and cost"],
  ["run", "Where to run it"],
] as const;
export type ModelTab = (typeof MODEL_TABS)[number][0];
export const modelTab = (v: unknown): ModelTab => MODEL_TABS.find(([id]) => id === v)?.[0] ?? "overview";
