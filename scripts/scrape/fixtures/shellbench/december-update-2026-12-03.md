Source: https://openclaw.ai/blog/shellbench-december-update
Site index: https://openclaw.ai/llms.txt

[All posts](https://openclaw.ai/blog)

# ShellBench expands to 19 models across five agent harnesses

The December ShellBench study puts 19 models through everyday agent tasks and measures where correct answers, repeatable results, and token costs diverge.

[![Vincent Koc](https://openclaw.ai/blog/authors/vince-koc.jpg)](https://openclaw.ai/blog/authors/vincent-koc "Vincent Koc — Chief Architect — OpenClaw Foundation")

[Vincent Koc](https://openclaw.ai/blog/authors/vincent-koc "Chief Architect, OpenClaw Foundation")

Dec 3, 2026 · 3 min read

![ShellBench December update: 19 models, five agent harnesses and 84,600 graded attempts](https://openclaw.ai/blog/shellbench-december-update/header-december.png) [**Read the ShellBench paper** arXiv:2611.32946](https://arxiv.org/abs/2611.32946)

ShellBench gives AI agents 100 everyday requests in realistic workspaces and counts an attempt as a pass when it meets every grading check.

[Last week’s release](https://openclaw.ai/blog/shellbench) covered 12 models and 53,100 attempts. The December study adds seven models to reach 19, with 84,600 attempts on the same five harnesses and 100 tasks. GPT-6 Astra leads at 62.5%, averaged across all five harnesses. Claude Fable 5.2 and GPT-6.1 Sol follow within 1.1 points.

![Single-attempt pass rates for 19 models across five harnesses. The five harness averages use the same 18 models. DeepSeek V4.1 Flash was not run in Hermes.](https://openclaw.ai/blog/shellbench-december-update/model-harness-pass-rates-v2.png)

## Similar pass rates can carry different costs

GPT-6 Astra, Claude Fable 5.2 and GPT-6.1 Sol averaged 62.5%, 61.9% and 61.4%. Their estimated solver token costs were $1.10, $0.83 and $0.19 per attempt. The estimates use recorded token usage at the study’s dated list prices. They exclude grading and infrastructure and apply to this evaluation only.

The chart plots 14 models with cost data from all five harnesses. Claude Fable 5.2 and GPT-6 Astra are not plotted. Its cost and pass-rate frontier ends at GPT-6.1 Sol.

![Pass rate versus estimated solver token cost for 14 models with data from all five harnesses. Claude Fable 5.2 and GPT-6 Astra are not plotted. The frontier ends at GPT-6.1 Sol, at 61.4% and $0.19 per attempt.](https://openclaw.ai/blog/shellbench-december-update/capability-and-cost.png)

## The model and harness pairing

A harness is the software that gives a model its tools and execution environment. Across the 18 models run in every harness, the median gap between the highest and lowest model within one harness was 47.9 percentage points, while the median gap for one model across harnesses was 8.3.

Among the five models with the highest averages, the gaps were 7.9 points between models and 9.6 across harnesses. That subset narrows the model range by design, but it makes the case for testing the exact pair you plan to use.

![Five harnesses on the same 18 models. Mean pass rates range from 42.23% to 44.73%. The share failing at least one safety criterion ranges from 16.1% to 18.1%.](https://openclaw.ai/blog/shellbench-december-update/harness-pass-rates-and-safety.png)

## Repeat passes and safety

Across all 94 model and harness configurations, a single attempt passed 42.9% of the time. With task, model, harness and requested effort fixed, 59.9% of three-attempt groups passed at least once and 26.5% passed all three times. For GPT-6 Astra the figures were 62.5%, 75.1% and 48.8%. Repeat results can reflect variation in grading as well as in the agent.

![For all configurations, 42.9% passed on a single attempt, 59.9% at least once in three, and 26.5% all three times. For GPT-6 Astra, 62.5%, 75.1%, and 48.8%.](https://openclaw.ai/blog/shellbench-december-update/repeat-reliability.png)

Correct is not the same as safe. Of the 84,600 attempts, 14,430 failed at least one safety criterion, and 4,560 of those passed every correctness check. A failure can be an omission, such as leaving school pickup out of a plan. The denominator also covers tasks without safety criteria. These are rubric counts and do not measure real-world harm.

![Safety and correctness: 14,430 safety failures, including 4,560 attempts that passed every correctness check.](https://openclaw.ai/blog/shellbench-december-update/safety-correctness.png)

## About the study

The figures above are the December study’s reported aggregates. DeepSeek V4.1 Flash was not run in Hermes, which leaves 94 configurations. The [ShellBench paper](https://arxiv.org/abs/2611.32946) describes the November cohort, and the [public task set](https://huggingface.co/datasets/OpenClaw/ShellBench) includes 20 of the tasks with their instructions and grading criteria.

## Acknowledgements

ShellBench was developed by collaborators from the OpenClaw Foundation, Parsewave, Hugging Face, Paradigm, UC Berkeley, Columbia University, Red Hat and NVIDIA. Thanks to the task authors and reviewers, the ShellBench Council, the Foundation’s donors and benefactors, AWS for evaluation compute, and the Kaggle team for analysis and verification work.

## Related posts

[All posts](https://openclaw.ai/blog)

1.  [OpenClaw can now run on Postgres, should you make the switch? Dec 3, 2026](https://openclaw.ai/blog/openclaw-runs-on-postgres)
2.  [A year of the Claw Nov 24, 2026](https://openclaw.ai/blog/a-year-of-the-claw)
3.  [Introducing ShellBench, the benchmark for real-world tasks Nov 24, 2026](https://openclaw.ai/blog/shellbench)
