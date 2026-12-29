import { createValsSource } from "./_vals";

export default createValsSource({
  sourceId: "vals-finance-index",
  slug: "finance_index",
  benchmarkId: "vals-finance-index",
  name: "Vals Finance Index",
  shortName: "Finance Index",
  category: "composite",
  description:
    "Vals AI's GDP-weighted index of agent performance on finance work: Finance Agent, Excel Modeling and Tax Agent Bench.",
  eligibleForDefault: false,
  defaultWeight: 0,
});
