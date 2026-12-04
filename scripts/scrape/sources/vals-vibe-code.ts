import { createValsSource } from "./_vals";

/** Vals archived 1.1 on 3 December 2026: /benchmarks/vibe-code now redirects to 1.1.1, and 1.1 lives on at its own versioned route. */
export default createValsSource({
  sourceId: "vals-vibe-code",
  slug: "vibe-code-v1-1",
  benchmarkId: "vals-vibe-code-v1-1",
  name: "Vibe Code Bench v1.1",
  shortName: "Vibe Code",
  category: "coding",
  description: "Can models build web applications from scratch? Vals AI's overall score for Vibe Code Bench v1.1.",
  eligibleForDefault: false,
  defaultWeight: 0,
});
