import { normalizeLabel } from "../../src/data/normalize";
import type { Model } from "../../src/data/types";

/** Singularity publishes Priors ids, including names that cannot be matched by label alone. */
export function singularityMatch(
  id: string,
  label: string,
  lab: string | undefined,
  current: Map<string, Model>,
  previous: Map<string, Model>,
): Model | undefined {
  // An old AA slug in the feed can bring back a retired page, splitting the score off from the release.
  // Only follow a punctuation change when the current label, lab and id all agree. Keep the publisher id on the row.
  if (!current.has(id) && id.startsWith("aa-")) {
    const n = normalizeLabel(label);
    const target = n.ok ? current.get(n.modelId) : undefined;
    if (target && target.labId === lab && target.name === label && id === `aa-${target.id.replaceAll(".", "-")}`)
      return target;
  }
  const m = current.get(id) ?? previous.get(id);
  return m && (m.name === label || m.aliases.includes(label.toLowerCase())) ? m : undefined;
}
