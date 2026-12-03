import { createValsSource } from "./_vals";

/** Version 1.1.1 (23 November 2026) keeps 1.1's applications and grades them more strictly; Vals archived 1.1 for it. */
export default createValsSource({
  sourceId: "vals-vibe-code-v1-1-1",
  slug: "vibe-code-v1-1-1",
  benchmarkId: "vals-vibe-code-v1-1-1",
  name: "Vibe Code Bench v1.1.1",
  shortName: "Vibe Code",
  category: "coding",
  description: "Can models build web applications from scratch? Vals AI's overall score for Vibe Code Bench v1.1.1.",
  supersedes: "vals-vibe-code-v1-1",
  eligibleForDefault: false,
  defaultWeight: 0,
});
