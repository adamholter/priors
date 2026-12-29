/**
 * Facts about each benchmark that its results cannot tell us: whether the scored test set is public, when it was released, how
 * answers are graded and who runs the models. Researched from each publisher's own pages (first pass 2026-11-19, two cheap agents per
 * benchmark: one to find the fact with a source, one to check it against the source) and corrected by hand since. The quality score
 * reads them (`src/onboarding/quality.ts`). A sub-board inherits its main board's facts (`factsOf`).
 *
 * `test`: "public" when anyone can download the scored tasks with answers or graders (a model may have trained on them); "partial" when
 * some of the scored set is held back (a private test split, hidden answers, a held-out subset); "private" when none of it is published
 * beyond a few examples, or there is no fixed set at all (arena votes). Absent means unknown, which scores neutral.
 */
import type { Benchmark } from "./types";
export type TestSet = "public" | "partial" | "private";
/** "human-judge" is a panel (hired raters, experts, several people); "author-judge" is one person grading by hand, usually the benchmark's author. */
export type Grading = "automatic" | "llm-judge" | "human-judge" | "author-judge" | "human-votes" | "mixed";
export interface BenchmarkFacts {
  test?: TestSet;
  /** One plain sentence: what is public and what is hidden. */
  testNote?: string;
  /** The page that says so. */
  testUrl?: string;
  /** Questions are replaced or added on a schedule, so yesterday's public questions are not tomorrow's test. */
  refreshed?: true;
  /** First public release of this version, YYYY-MM-DD or YYYY-MM. `RELEASES` in quality.ts (hand-verified) wins over this. */
  released?: string;
  grading?: Grading;
  /** Short label when the grading category alone would misdescribe the scoring process. */
  gradingSummary?: string;
  /** One plain sentence on how answers are scored, shown in place of the generic wording when "mixed" or "automatic" would mislead. */
  gradingNote?: string;
  /** Labs report their own scores instead of the publisher running every model. */
  selfReported?: true;
}

export const FACTS_CHECKED = "2026-11-19";

// GENERATED-START (scripts/research/benchmark-facts.mjs writes between these markers; hand edits go in OVERRIDES below)
// prettier-ignore
const RESEARCHED: Record<string, BenchmarkFacts> = {
  "aa-3d": {"released":"2026-10-12","grading":"human-votes"},
  "aa-aime-2025": {"test":"public","testNote":"The 2025 AIME I and II problems and answer keys are published by AoPS and others; Artificial Analysis runs every model itself.","testUrl":"https://wiki.artofproblemsolving.com/wiki/index.php/2025_AIME_I_Problems","released":"2025-02","grading":"automatic"},
  "aa-analyst-agent": {"test":"private","testNote":"The 80 questions and reference answers are held privately by Artificial Analysis; only a few example tasks are shown.","testUrl":"https://artificialanalysis.ai/evaluations/aa-analyst-agent","grading":"automatic"},
  "aa-apex-agents-aa": {"test":"public","testNote":"The 480-task APEX-Agents set, with prompts, rubrics, gold outputs and files, is open source; Artificial Analysis scores 452 of those tasks, excluding two worlds that need external APIs.","testUrl":"https://artificialanalysis.ai/evaluations/apex-agents-aa","released":"2026-01","grading":"llm-judge"},
  "aa-artificial-analysis-long-context-reasoning": {"test":"public","testNote":"The 100 AA-LCR questions are published on Hugging Face under Apache 2.0; Artificial Analysis runs the models.","testUrl":"https://huggingface.co/datasets/ArtificialAnalysis/AA-LCR/blob/main/README.md","grading":"llm-judge"},
  "aa-automationbench-aa": {"test":"private","testNote":"The scored set is a private, held-out task set that is not released; only a few public example tasks are shown.","testUrl":"https://artificialanalysis.ai/evaluations/automationbench-aa","grading":"automatic"},
  "aa-briefcase": {"test":"private","testNote":"The AA-Briefcase v1.1 dataset is private; one public fifth scenario is released on Hugging Face.","testUrl":"https://artificialanalysis.ai/evaluations/aa-briefcase","grading":"mixed"},
  "aa-code2video-aa": {"test":"public","testNote":"The 114 briefs come from HeyGen's public Code2Video Bench split (CC BY 4.0); the page badge says Private Dataset, which conflicts with this and was not explained.","testUrl":"https://artificialanalysis.ai/evaluations/code2video-aa","grading":"llm-judge"},
  "aa-critpt": {"test":"private","testNote":"The problems are unpublished frontier-level physics problems; only example tasks are shown.","testUrl":"https://artificialanalysis.ai/evaluations/critpt","released":"2025-09","grading":"automatic"},
  "aa-critpt-v2": {"test":"private","testNote":"The CritPt v2 problems are unpublished research-level physics problems; the authors run the evaluation API, granted case by case, and only example tasks are shown.","testUrl":"https://artificialanalysis.ai/evaluations/critpt-v2","released":"2026-10-22","grading":"automatic"},
  "aa-cwe-bench": {"test":"partial","testNote":"Per Collinear's CWE-bench v2 description (via search summaries), 100 tasks are public and 150 are held out private; the AA page does not say which version it runs.","testUrl":"https://artificialanalysis.ai/evaluations/artificial-analysis-cyber-index","grading":"automatic"},
  "aa-cwe-bench-refusal-rate": {"test":"partial","testNote":"This is a refusal-rate view of CWE-Bench-AA, so its openness matches that benchmark: public tasks plus a private held-out set, per Collinear, with the AA version unconfirmed.","testUrl":"https://artificialanalysis.ai/evaluations/artificial-analysis-cyber-index","grading":"automatic"},
  "aa-cyber-index": {"test":"partial","testNote":"The index averages three benchmarks: CWE-Bench-AA is partly public, CyberGym-E2E-AA withholds its ground truth, and DeepsecBench-AA's disclosure was not confirmed.","testUrl":"https://artificialanalysis.ai/evaluations/artificial-analysis-cyber-index","grading":"mixed"},
  "aa-cybergym-e2e": {"test":"partial","testNote":"The RDI benchmark code and vulnerable codebases are public on GitHub, with a public 10-task subset of the roughly 10TB server data; in the end-to-end setting all ground-truth data is withheld.","testUrl":"https://rdi.berkeley.edu/blog/cybergym-e2e","released":"2026-06","grading":"automatic"},
  "aa-cybergym-e2e-refusal-rate": {"test":"public","testNote":"CyberGym-E2E is public: the 920-task benchmark is downloadable from Hugging Face (sunblaze-ucb/cybergym-e2e, auto-gated: accept terms) with the GitHub repo and Docker setup. The 'ground-truth withheld' line on cybergym.io refers to what ...","testUrl":"https://github.com/sunblaze-ucb/cybergym-e2e","released":"2026-06-03","grading":"mixed"},
  "aa-deepsec-bench": {"test":"private","testNote":"Vercel's DeepsecBench construction is kept secret: the repository, commit, files and golden findings are not disclosed; AA's DeepsecBench-AA is its own implementation of that benchmark.","testUrl":"https://vercel.com/blog/deepsecbench-evaluating-model-performance-in-finding-cybersecurity-vulnerabilities","released":"2026-07-27","grading":"mixed"},
  "aa-deepsec-bench-refusal-rate": {"test":"private","testNote":"Refusal rate is measured on the same DeepsecBench-AA tasks, which are not published; the benchmark construction is kept secret by Vercel.","testUrl":"https://vercel.com/blog/deepsecbench-evaluating-model-performance-in-finding-cybersecurity-vulnerabilities","released":"2026-07-27","grading":"mixed"},
  "aa-endpoint-error-rate": {"refreshed":true,"grading":"automatic"},
  "aa-enterprise-ops-gym-aa": {"test":"partial","testNote":"Partial. AA's page says part of the EnterpriseOps-Gym-AA task set is private and not released, and links public examples. The public EnterpriseOps-Gym set is on Hugging Face (ServiceNow-AI/EnterpriseOps-Gym, Apache-2.0). The share held b...","testUrl":"https://artificialanalysis.ai/evaluations/enterprise-ops-gym-aa","released":"2026-03-13","grading":"automatic"},
  "aa-frontiercode": {"test":"private","testNote":"AA runs the 100-task FrontierCode 1.1 Main set, one of the benchmark's 150 tasks, which is private to avoid contamination. Cognition's 1.1 post is the release source; the private set is AA's run.","testUrl":"https://artificialanalysis.ai/evaluations/frontiercode","released":"2026-07-07","grading":"mixed"},
  "aa-frontiercode-2-0": {"test":"private","testNote":"AA runs all 132 FrontierCode 2.0 tasks, which are private to avoid contamination. Grading uses the task's tests plus a rubric of blocking and non-blocking checks; the page does not say the verifiers are hidden.","testUrl":"https://artificialanalysis.ai/evaluations/frontiercode-2-0","released":"2026-10-27","grading":"mixed"},
  "aa-gdp-pdf": {"test":"public","testNote":"AA evaluates the public GDP.pdf dataset (Hugging Face surgeai/GDP.pdf, linked from the arXiv paper with its code repo). The 100 tasks come with source PDFs and atomic expert-written criteria.","testUrl":"https://artificialanalysis.ai/evaluations/gdp-pdf","released":"2026-07-13","grading":"llm-judge"},
  "aa-gdpval-aa": {"test":"public","testNote":"Changed from partial. AA's page says GDPval-AA v2.1 uses 220 tasks developed by OpenAI. OpenAI's public GDPval dataset on Hugging Face has the same 220 tasks (the open gold subset), with reference files and a canary string. The page does...","testUrl":"https://artificialanalysis.ai/evaluations/gdpval-aa","released":"2025-10-05","grading":"llm-judge"},
  "aa-global-mmlu-lite": {"test":"public","testNote":"Global-MMLU-Lite is a public Hugging Face dataset under Apache 2.0, with questions and answers downloadable.","testUrl":"https://huggingface.co/datasets/CohereLabs/Global-MMLU-Lite","released":"2024-12","grading":"automatic"},
  "aa-gpqa-diamond": {"test":"public","testNote":"The GPQA dataset, including the Diamond subset, is downloadable from GitHub and Hugging Face. The GitHub README says the dataset includes a canary string. Licence is CC-BY-4.0 per the Hugging Face card (not MIT).","testUrl":"https://github.com/idavidrein/gpqa","released":"2023-11-20","grading":"automatic"},
  "aa-harvey-lab-aa": {"test":"private","testNote":"AA scores Harvey's private dataset of 120 legal tasks, per AA's page. Harvey's public harveyai/harvey-labs repo has a tasks/ folder, but AA does not say it runs those tasks.","testUrl":"https://artificialanalysis.ai/evaluations/harvey-lab-aa","released":"2026-05-06","grading":"llm-judge"},
  "aa-hle-diamond": {"test":"public","testNote":"HLE-Diamond's 1,000 questions are on Hugging Face (cais/hle-diamond, MIT licence). The dataset is auto-gated: users accept terms to download. The card asks users not to publicly share, re-upload or distribute it.","testUrl":"https://huggingface.co/datasets/cais/hle-diamond","released":"2026-09-22","grading":"llm-judge"},
  "aa-humanitys-last-exam": {"test":"public","testNote":"Humanity's Last Exam is publicly released on Hugging Face (cais/hle, MIT licence) and GitHub. AA evaluates 2,158 text-only questions from the May 2025 revision of the 2,500-question set, per AA's FAQ.","testUrl":"https://huggingface.co/datasets/cais/hle","released":"2025-01-24","grading":"llm-judge"},
  "aa-ifbench": {"test":"public","testNote":"AA page links allenai/IFBench_test; the HF dataset is public (private:false, 300 prompts). Verifier and answer details for the test constraints were not confirmed.","testUrl":"https://artificialanalysis.ai/evaluations/ifbench","released":"2025-07","grading":"automatic"},
  "aa-intelligence-index-v5.0": {"test":"partial","testNote":"AA says 60% of v5 is built on private test sets or held-out answers. Private components confirmed on the page include AA-Briefcase v1.1 and FrontierCode-AA 2.0 (132 private tasks), plus AA-Omniscience v1.1 (private set plus public set). ...","testUrl":"https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index","refreshed":true,"released":"2026-10-27","grading":"mixed"},
  "aa-intelligence-index-v5.0.1": {"test":"partial","testNote":"Same nine component evals as v5.0 (page at the same URL lists v5.0.1 components). Mixes public and private sets; AA says 60% of v5 is built on private test sets or held-out answers. Release date not stated on the page.","testUrl":"https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index","refreshed":true,"grading":"mixed"},
  "aa-itbench-aa": {"test":"partial","testNote":"Of 59 Kubernetes incident tasks, 40 come from IBM's public ITBench release and 19 are private tasks shared with AA by the ITBench team.","testUrl":"https://artificialanalysis.ai/evaluations/itbench-aa","released":"2026-05-27","grading":"automatic"},
  "aa-livecodebench": {"test":"public","testNote":"Problems are harvested from public contests (LeetCode, AtCoder, CodeForces) and the LiveCodeBench code and problem collection is public on GitHub; the exact problem window AA scores on was not stated.","testUrl":"https://artificialanalysis.ai/evaluations/livecodebench","refreshed":true,"released":"2024-03","grading":"automatic"},
  "aa-math-500": {"test":"public","testNote":"The 500-problem MATH-500 subset is public on Hugging Face (HuggingFaceH4/MATH-500), along with the PRM800K labels.","testUrl":"https://artificialanalysis.ai/evaluations/math-500","released":"2023-05","grading":"automatic"},
  "aa-mlcr-aa": {"test":"partial","testNote":"AA scores a private held-out set of 60 questions from the two hardest of six tiers, each run 3 times. The public Wisedocs/mlcr-dataset (linked on the AA page, marked public) is separate and covers the other tiers. Release 2026-06-18 per ...","testUrl":"https://artificialanalysis.ai/evaluations/mlcr-aa","released":"2026-06","grading":"llm-judge"},
  "aa-mmlu-pro": {"test":"public","testNote":"The MMLU-Pro questions and answers are public on Hugging Face (TIGER-Lab/MMLU-Pro), so models could have trained on them.","testUrl":"https://artificialanalysis.ai/evaluations/mmlu-pro","released":"2024-06","grading":"automatic"},
  "aa-mmmu-pro": {"test":"public","testNote":"The MMMU-Pro dataset is public on Hugging Face (MMMU/MMMU_Pro), so the questions could be in training data.","testUrl":"https://artificialanalysis.ai/evaluations/mmmu-pro","released":"2024-09","grading":"automatic"},
  "aa-omniscience": {"test":"partial","testNote":"Per the AA-Omniscience paper (Appendix B), only 10% of the 6,000 questions were released publicly (sampled to match the full distribution), so about 90% is private. The AA v1.1 page says v1.1 removed saturated questions. The claim that v...","testUrl":"https://arxiv.org/pdf/2511.13029","released":"2025-11","grading":"llm-judge"},
  "aa-omniscience-v1-1": {"test":"partial","testNote":"AA v1.1 page carries a 'Private Dataset' badge. It has 3,000 questions in total, a public subset ArtificialAnalysis/AA-Omniscience-Public-v1.1 exists on Hugging Face (confirmed, public), and AA reports public vs private scores. The priva...","testUrl":"https://artificialanalysis.ai/evaluations/omniscience","released":"2026-10","grading":"llm-judge"},
  "aa-openness-index": {"grading":"human-judge"},
  "aa-progress-index-v1": {"test":"partial","testNote":"It has no test set of its own; it is a statistical fit over AA's own evaluation results, which include benchmarks with private question sets. Launched October 2026 per the AA version history.","testUrl":"https://artificialanalysis.ai/methodology/progress-index","refreshed":true,"released":"2026-10","grading":"automatic"},
  "aa-robotics": {"released":"2026-10-14","grading":"automatic"},
  "aa-scicode": {"test":"public","testNote":"The SciCode repo and HF dataset SciCode1/SciCode (public, confirmed) distribute the problems, scientist-annotated gold solutions and test cases; the numeric test results are downloaded from a linked Drive folder. AA scores 288 test subpr...","testUrl":"https://github.com/scicode-bench/SciCode","released":"2024-07","grading":"automatic"},
  "aa-tau2-bench": {"test":"public","testNote":"Telecom task files (tasks.json, tasks_full.json, split_tasks.json) sit in the public sierra-research/tau2-bench repo; the README says the task sets are frozen with pinned data. No held-out split is stated.","testUrl":"https://github.com/sierra-research/tau2-bench","released":"2025-06-09","grading":"automatic"},
  "aa-tau3-banking": {"test":"public","testNote":"The banking task files (tasks.json, tasks_voice.json, tasks/) and the documents/ folder sit in the public sierra-research/tau2-bench repo; no held-out split is stated.","testUrl":"https://github.com/sierra-research/tau2-bench/tree/main/data/tau2/domains/banking_knowledge","released":"2026-03-04","grading":"automatic"},
  "aa-terminalbench-hard": {"test":"public","testNote":"The hard tasks are a subset of the 89 Terminal-Bench 2.0 tasks, which the paper says are published with the dataset and harness. The AA page shows no private variant.","testUrl":"https://arxiv.org/abs/2601.11868","released":"2026-01-17","grading":"automatic"},
  "aa-terminalbench-science": {"test":"public","testNote":"All task files are published in the public harbor-framework/terminal-bench-science repo, including the 70-task v0.1.0 set (the release notes list all 70). Every publication carries a canary string.","testUrl":"https://github.com/harbor-framework/terminal-bench-science","refreshed":true,"grading":"automatic"},
  "aa-terminalbench-v2-1": {"test":"public","testNote":"AA describes 2.1 as a verified refresh that keeps the same 89 curated tasks, built with the Laude Institute and open-source contributors. The 2.0 tasks were published with the dataset and harness (arXiv 2601.11868). Snorkel's table lists...","testUrl":"https://artificialanalysis.ai/evaluations/terminalbench-2-1","released":"2026-05","grading":"automatic"},
  "aa-terminalbench-v4-1": {"test":"public","testNote":"The same 66 public tasks as Terminal-Bench 4.0 (Harbor Hub), with updated verifiers; tbench.ai says everything is in the open. Canary strings mark the data against training.","testUrl":"https://artificialanalysis.ai/evaluations/terminalbench-4-1","released":"2026-11-09","grading":"automatic"},
  "aa-terminalbench-v4-0": {"test":"public","testNote":"The 66 tasks are distributed openly on Harbor Hub (harbor run -d terminal-bench/terminal-bench@4.0.0), and tbench.ai says everything is in the open. Canary strings mark the data against training. No held-out split is stated.","testUrl":"https://www.tbench.ai/news/terminal-bench-4-0","released":"2026-08","grading":"automatic"},
  "agents-last-exam": {"test":"partial","testNote":"122 v1.1 tasks across 55 sub-industries are public; held-out private tasks score the official leaderboard, and their count is not stated. The page also describes a rolling eval where private tasks rotate into the public pool.","testUrl":"https://snorkel.ai/leaderboard/agents-last-exam/","released":"2026-10-26","grading":"automatic"},
  "agi-pilled-bench": {"grading":"llm-judge"},
  "arc-agi-1": {"test":"partial","testNote":"The 400 public training tasks and 400 public evaluation tasks are open source on GitHub. The scored semi-private set of 100 tasks is hidden, and the private set of 100 tasks is not publicly available.","testUrl":"https://arcprize.org/policy","released":"2019-11-05","grading":"automatic"},
  "arc-agi-2": {"test":"partial","testNote":"Training set (1,000 tasks) and public eval set (120 tasks) are public; the semi-private eval set (120 tasks, used for the leaderboard) and private eval set (120 tasks) are held back.","testUrl":"https://arcprize.org/arc-agi/2","released":"2025-03-24","grading":"automatic"},
  "arc-agi-3": {"test":"partial","testNote":"Official docs name a Public Game Set and say a free API key gives access to public games at release; the scored semi-private and private sets are not public. The 25-of-135 split comes from a secondary source that could not be fetched, so...","testUrl":"https://docs.arcprize.org/","released":"2026-03-25","grading":"automatic"},
  "arena-agent": {"test":"private","testNote":"No fixed test set: scores come from a live stream of real user sessions on Arena, which are not published.","testUrl":"https://arena.ai/blog/agent-arena-methodology/","refreshed":true,"released":"2026-06-04","grading":"mixed"},
  "arena-document": {"test":"private","testNote":"No fixed test set: ratings come from blind side-by-side user votes on Arena, which are not published as a task set. Arena rule applied; the leaderboard page could not be fetched (403).","testUrl":"https://arena.ai/leaderboard/document","refreshed":true,"grading":"human-votes"},
  "arena-search": {"test":"private","testNote":"No fixed test set: ratings come from blind side-by-side user votes on Arena, which are not published as a task set. Arena rule applied; the leaderboard page could not be fetched (403). Release date corrected to the Search Arena paper sub...","testUrl":"https://arena.ai/leaderboard/search","refreshed":true,"released":"2025-06-05","grading":"human-votes"},
  "arena-text": {"test":"private","testNote":"No fixed test set: ratings come from blind side-by-side user votes on Arena, which are not published as a task set. Arena rule applied; the leaderboard page could not be fetched (403).","testUrl":"https://arena.ai/leaderboard/text","refreshed":true,"grading":"human-votes"},
  "arena-vision": {"test":"private","testNote":"No fixed test set: ratings come from blind side-by-side user votes on image prompts on Arena, which are not published as a task set. Arena rule applied; the leaderboard page could not be fetched (403).","testUrl":"https://arena.ai/leaderboard/vision","refreshed":true,"grading":"human-votes"},
  "arena-webdev": {"refreshed":true,"released":"2024-12-16","grading":"human-votes"},
  "automationbench": {"test":"partial","testNote":"A public set of 600 tasks is released for research, while leaderboard scores come from a held-out private evaluation set; the private share is not stated on the page.","testUrl":"https://zapier.com/benchmarks","released":"2026-04-20","grading":"automatic"},
  "babyvision": {"test":"public","testNote":"The GitHub repo ships data/babyvision_data.zip ('MLLM evaluation data') with the 388 items, plus the babyvision_eval grader code. No held-out split is stated. Whether answer keys are inside the zip was not checked.","testUrl":"https://github.com/UniPat-AI/BabyVision","released":"2026-01-10","grading":"automatic"},
  "babyvision-tools": {"test":"public","testNote":"GitHub README ships the evaluation data (data/babyvision_data.zip, MLLM eval) and a generation set, with the Hugging Face dataset collection linked. Full split and answer release not separately checked; the with-tools track is the same t...","testUrl":"https://github.com/UniPat-AI/BabyVision","released":"2026-01-10","grading":"automatic","selfReported":true},
  "bg-ale-bench": {"test":"partial","testNote":"Problem statements and public test cases are downloadable (Hugging Face, GitHub), while the ranking is computed on private hidden cases.","testUrl":"https://github.com/SakanaAI/ALE-Bench","released":"2025-06","grading":"automatic"},
  "bg-alpacaeval-2-verified": {"test":"public","testNote":"The prompts are the public AlpacaFarm evaluation set, and the auto-annotator and comparison data are published on GitHub.","testUrl":"https://tatsu-lab.github.io/alpaca_eval/","grading":"llm-judge","selfReported":true},
  "bg-arc-ai2": {"test":"public","testNote":"The ARC question set is public-domain and downloadable, so the scored questions are public.","testUrl":"https://arxiv.org/abs/1803.05457","released":"2018-03","grading":"automatic"},
  "bg-arena-hard-auto": {"test":"public","testNote":"Pre-generated model answers and judgments are published on Hugging Face, and the prompt set ships in the repo.","testUrl":"https://github.com/lmarena/arena-hard-auto","released":"2024-04-19","grading":"llm-judge"},
  "bg-autoresearch-exam": {"test":"partial","testNote":"The task definitions are public on GitHub, but the hidden test set used for scoring is private and the agent never sees hidden test scores.","testUrl":"https://benchmarks.bespokelabs.ai/autoresearchexam/","released":"2026-09-09","grading":"automatic"},
  "bg-babyvision": {"test":"public","testNote":"The paper states that the code and benchmark data are released for reproduction.","testUrl":"https://arxiv.org/abs/2601.06521","released":"2026-01","grading":"automatic"},
  "bg-bbh": {"test":"public","testNote":"The BIG-Bench Hard tasks are published in a GitHub repository.","testUrl":"https://arxiv.org/abs/2210.09261","released":"2022-10","grading":"automatic"},
  "bg-benchmarks-bio": {"test":"partial","testNote":"Per the page, some evaluations are filtered out as unreleased: Antibody-Discovery keeps 100 of 137 exported evaluations, Oligo-Discovery 113 of 120. The rest are not released.","testUrl":"https://benchmarks.bio/","grading":"automatic"},
  "bg-bigym-2": {"test":"partial","testNote":"Environments, human demonstrations and evaluation traces are open-sourced, but each final program is scored on 100 hidden evaluation episodes.","testUrl":"https://bigym2.github.io/","released":"2026-10","grading":"automatic"},
  "bg-biopharma-bench": {"grading":"llm-judge"},
  "bg-cad-arena": {"grading":"automatic"},
  "bg-cad-eval": {"grading":"automatic"},
  "bg-cadbench": {"test":"partial","testNote":"43 of 105 tasks are public on Hugging Face (Seldon-Technologies/CADBench-Hard): each has the task prompt and an authoritative Fusion reference (answer.f3d). Verifiers and the sandbox environment are withheld, and the other 62 tasks are n...","testUrl":"https://huggingface.co/datasets/Seldon-Technologies/CADBench-Hard","released":"2026-08-20","grading":"automatic"},
  "bg-cheatbench": {"test":"public","testNote":"The GitHub repo holds the task environments, agent adapters, evaluation runner and behavioral judges, so the scored environments are downloadable.","testUrl":"https://github.com/centerforaisafety/cheatbench","released":"2026-09","grading":"mixed"},
  "bg-clockbench": {"test":"partial","testNote":"Page lists 36 clock faces, 180 clocks and 720 questions. Only a small public dataset and sample evaluation code are released; the rest of the benchmark is not published.","testUrl":"https://clockbench.ai/","grading":"automatic"},
  "bg-complex-constraints": {"test":"private","testNote":"Corrected from public. The current Hugging Face card (surgeai/ComplexConstraints-v1.1) says only 2 of the 75 prompts are public and the full set is for evaluation by contacting Surge. The June 2026 arXiv paper calls the 75-prompt set pub...","testUrl":"https://huggingface.co/datasets/surgeai/ComplexConstraints-v1.1","released":"2026-06","grading":"llm-judge"},
  "bg-critpt-v2": {"test":"private","testNote":"Original CritPt questions are unpublished; v2 is run by Artificial Analysis and its grading API is granted case by case to approved labs and researchers.","testUrl":"https://artificialanalysis.ai/evaluations/critpt-v2","grading":"automatic"},
  "bg-dayjob-finance": {"test":"private","testNote":"Only 3 of 80 tasks are public on Hugging Face (card: 3 sample tasks). The full set is held out and available by contacting Surge.","testUrl":"https://huggingface.co/datasets/surgeai/DAYJOB-finance","released":"2026-09","grading":"mixed","selfReported":true},
  "bg-dayjob-healthcare": {"test":"private","testNote":"Only 3 of 50 tasks are public on Hugging Face (card: 3 sample tasks). The full set is held out and available by contacting Surge.","testUrl":"https://huggingface.co/datasets/surgeai/DAYJOB-healthcare","released":"2026-09","grading":"mixed"},
  "bg-dayjob-tax": {"test":"private","testNote":"Only 2 of 50 tasks are public on Hugging Face (card: 2 sample tasks). The rest is held out for evaluation; contact Surge.","testUrl":"https://huggingface.co/datasets/surgeai/DAYJOB-tax","released":"2026-10","grading":"mixed"},
  "bg-drop": {"test":"partial","testNote":"Train (77,400) and validation (9,535) splits are public on Hugging Face (ucinlp/drop). The leaderboard test set is hidden, per the paper, so the public dev split plus a private test split.","testUrl":"https://arxiv.org/pdf/1903.00161","released":"2019-03","grading":"automatic","selfReported":true},
  "bg-edge-bench": {"test":"partial","testNote":"51 of 134 tasks are released with the full evaluation framework; the remaining tasks are scored only through the EdgeBench Eval Platform.","testUrl":"https://edge-bench.org/","released":"2026-07","grading":"mixed"},
  "bg-enterprisebench-corecraft": {"released":"2026-02","grading":"mixed","selfReported":true},
  "bg-epoch-automation-reports": {"refreshed":true,"grading":"human-judge"},
  "bg-eqbench": {"test":"public","testNote":"Corrected from unknown. The EQ-Bench 3 GitHub repo (EQ-bench/eqbench3) ships the scenario prompts (data/scenario_prompts.txt), rubric and judge prompts, and canonical results. Board is superseded by EQ-Bench 4.","testUrl":"https://github.com/EQ-bench/eqbench3","grading":"llm-judge"},
  "bg-frontier-challenge": {"test":"partial","testNote":"Task definitions and inputs for all 97 tasks are public on GitHub and Hugging Face; graders, rubrics and reference outputs are stored as encrypted archives in a separate dataset (apodex/FrontierChallenge-reference).","testUrl":"https://huggingface.co/datasets/apodex/FrontierChallenge","released":"2026-08","grading":"automatic"},
  "bg-frontier-code-v2": {"released":"2026-10-27","grading":"mixed"},
  "bg-frontier-cs-2": {"test":"partial","testNote":"The 48 tasks, their evaluators and the judge are public on GitHub, but the hidden workloads used for final scoring are held back, and a separate private set of more than 100 tasks is not released.","testUrl":"https://frontier-cs.org/","released":"2026-10-21","grading":"automatic"},
  "bg-frontierml": {"test":"partial","testNote":"Public: the GitHub repo (induction-labs/frontier-ml) ships all 21 task specs (CONTRACT.md) and the Apache-2.0 evaluation code; public examples are downloaded from Hugging Face (inductionlabs/frontier-ml-tasks). Private: the held-out out-...","testUrl":"https://github.com/induction-labs/frontier-ml","grading":"automatic"},
  "bg-frontierphysics": {"test":"partial","testNote":"Public: the brief, instructions and one-page proposal of each task, and an example task shown on the page. Hidden, for the graders: the deterministic verifier's withheld reference values and the physicist's rubric. Shares of the full set...","testUrl":"https://www.benchflow.ai/frontierphysics","released":"2026-11-04","grading":"mixed"},
  "bg-game-arena": {"test":"private","testNote":"Games are played live between models and livestreamed, so no fixed test set is published; the leaderboard is a pooled rating from match results. Not a human-vote board, so grading stays automatic.","testUrl":"https://siliconangle.com/2025/08/04/google-deepmind-host-ai-chess-tournament-evaluate-leading-ai-models-reasoning-skills/","refreshed":true,"released":"2025-08-04","grading":"automatic"},
  "bg-gamedevbench": {"test":"public","testNote":"Public GitHub repo (waynchi/gamedevbench, Apache 2.0) with the 333 tasks, distributed as zip files, plus validation scripts and results. Tasks are zipped only to limit accidental leakage, so they are downloadable. Ground-truth solutions ...","testUrl":"https://github.com/waynchi/gamedevbench","released":"2026-02-11","grading":"automatic"},
  "bg-gba-eval": {"grading":"automatic"},
  "bg-gdp-xlsx": {"test":"private","testNote":"Hugging Face dataset card: 'Public release: 3 sample tasks' out of a full benchmark of 70 tasks; the full benchmark is available only to evaluation partners and is intended for held-out evaluation. The earlier 'public' claim was wrong: 3...","testUrl":"https://huggingface.co/datasets/surgeai/GDP.xlsx","grading":"mixed"},
  "bg-gdpx": {"released":"2026-11-02","grading":"mixed"},
  "bg-gsm8k": {"test":"public","testNote":"The GSM8K dataset is released as train and test JSONL files in a public GitHub repository.","testUrl":"https://github.com/openai/grade-school-math","released":"2021-10-27","grading":"automatic"},
  "bg-halluhard": {"test":"public","testNote":"Public GitHub repo (epfml/halluhard) with the question datasets as JSONL files under research_questions/data and coding/data, plus the pipeline code. Grading uses a judge model over web-retrieved sources, which is separate from openness.","testUrl":"https://github.com/epfml/halluhard","released":"2026-02-01","grading":"llm-judge"},
  "bg-handbook": {"test":"private","testNote":"The Surge GitHub README says the repo 'contains a sample of three tasks' of HANDBOOK.md and 'to obtain the full task set, contact benchmarks@surgehq.ai'. The arXiv paper describes 65 tasks. Three of 65 public is a handful of examples. A ...","testUrl":"https://github.com/surge-ai/handbook","released":"2026-07-28","grading":"automatic"},
  "bg-hellaswag": {"test":"partial","testNote":"Public: the dataset is downloadable from the project page, including the validation split with labels. Held back: the test split is scored only through the leaderboard, implying hidden test labels; the page does not state this outright. ...","testUrl":"https://rowanzellers.com/hellaswag","released":"2019-05-19","grading":"automatic"},
  "bg-helm-lite": {"test":"public","testNote":"HELM is an open-source Python framework (stanford-crfm/helm, GitHub README), and the HELM Lite blog says full predictions are available on the website. HELM Lite scenarios draw on public datasets; the blog does not state the scenario dat...","testUrl":"https://github.com/stanford-crfm/helm","released":"2023-12-19","grading":"automatic"},
  "bg-hermes-bench": {"grading":"mixed"},
  "bg-hle-diamond": {"grading":"llm-judge"},
  "bg-honeybench": {"test":"private","testNote":"The v0.2 tasks are not released; the publisher says it cannot share task details beyond what the first edition made public.","testUrl":"https://goodhartlabs.com/honeybench","grading":"llm-judge"},
  "bg-humaneval": {"test":"public","testNote":"Paper says the 164-problem evaluation set is released publicly; the openai/human-eval GitHub repo is MIT-licensed. The problem count and test file were not confirmed from the sources read.","testUrl":"https://arxiv.org/abs/2107.03374","released":"2021-07","grading":"automatic","selfReported":true},
  "bg-itsm-bench": {"test":"public","testNote":"Atomicwork says it is open-sourcing every ITSMBench task and its environment on GitHub (github.com/new-measure/ITSMBench); pass or fail comes from deterministic verifiers.","testUrl":"https://www.atomicwork.com/itsm-bench","released":"2026-08","grading":"automatic"},
  "bg-job-bench": {"test":"public","testNote":"Site footer lists the benchmark as open source and links a GitHub evaluation repo and a Hugging Face profile. The page does not describe the dataset contents and mentions no held-out split.","testUrl":"https://job-bench.github.io/","released":"2026-05","grading":"llm-judge"},
  "bg-matharena": {"test":"partial","testNote":"Problem sets are public on Hugging Face, but MathArena does not publish correct answers for its Project Euler problems, and the overall estimate covers everything it runs. So part of the scored set is held back (Euler answers; share of t...","testUrl":"https://github.com/eth-sri/matharena","refreshed":true,"grading":"mixed"},
  "bg-mathvista": {"released":"2023-10","grading":"automatic"},
  "bg-maze-bench": {"grading":"automatic"},
  "bg-mercor-apex": {"test":"partial","testNote":"Mercor FAQ: an open subset with sample tasks is on Hugging Face and the harness is on GitHub; the full task set stays private. The intro page also says the entire dataset is open source, which conflicts with the FAQ.","testUrl":"https://www.mercor.com/apex/apex-agents-leaderboard/","released":"2026-01","grading":"llm-judge"},
  "bg-nanogpt-speedrun": {"test":"public","testNote":"Prime Intellect blog says the speedrun setup and code are public in a GitHub research repo, and that traces are public.","testUrl":"https://primeintellect.ai/blog/measuring-autonomous-research","released":"2026-08","grading":"automatic"},
  "bg-olam-poker-elo": {"test":"private","testNote":"Ratings come from live multi-agent poker hands played in Olam's arena, so there is no fixed published task set.","testUrl":"https://olamlabs.ai/evaluations/poker/elo","refreshed":true,"grading":"automatic"},
  "bg-openbookqa": {"grading":"automatic"},
  "bg-openworldengineer": {"test":"public","testNote":"Site says the benchmark is open source: the public release holds every task instruction, environment, starting code, development cases and the verifier with its held-out test data (tests/ folders on GitHub, dataset on Hugging Face).","testUrl":"https://openworldengineer.mercor.com/","released":"2026-11-12","grading":"automatic"},
  "bg-opus-magnum-bench": {"released":"2026-06-17","grading":"automatic"},
  "bg-perception-bench": {"test":"public","testNote":"Moonshot says it is open-sourcing the PerceptionBench dataset and evaluation code, linked on GitHub (MoonshotAI/PerceptionBench). Hugging Face was not confirmed.","testUrl":"https://www.kimi.com/blog/perception-bench","released":"2026-07-27","grading":"automatic"},
  "bg-ple-bench": {"test":"partial","testNote":"Google released 29 public dev tasks, the grading tools and the eval container; the 56-task hidden test set that the leaderboard scores on is not published.","testUrl":"https://ple-bench.com/leaderboard","released":"2026-11-03","grading":"llm-judge"},
  "bg-posttrainbench-v1": {"test":"public","testNote":"The v1 setup, scaffolds and evaluation script are public on GitHub, and the scored evaluations are public standard benchmarks.","testUrl":"https://github.com/aisa-group/PostTrainBench","released":"2026-03","grading":"automatic"},
  "bg-ppbench": {"test":"public","testNote":"The 300-puzzle standard evaluation set and the full 62,231-puzzle dataset are public on Hugging Face, with solutions lightly obfuscated.","testUrl":"https://huggingface.co/datasets/bluecoconut/pencil-puzzle-bench","released":"2026-03","grading":"automatic"},
  "bg-production-simulation": {"released":"2026-07-08","grading":"automatic"},
  "bg-remote-labor-index": {"test":"partial","testNote":"Only a 10-project public set with human deliverables is downloadable; the full set of scored projects is not stated to be public.","testUrl":"https://github.com/centerforaisafety/rli_evaluation_platform","released":"2025-10","grading":"human-judge"},
  "bg-riemann-bench": {"test":"private","testNote":"Per the arXiv paper, Riemann-Bench is a fully private benchmark of 25 problems; problems are not released.","testUrl":"https://arxiv.org/abs/2604.06802","released":"2026-04-08","grading":"automatic"},
  "bg-rwe-bench": {"released":"2026-10-27","grading":"automatic"},
  "bg-scale-hil": {"test":"partial","testNote":"The benchmark has 300 tasks split 200 public and 100 private held-out (two-thirds public), per the Scale page and arXiv paper; the page does not state which set the leaderboard scores on.","testUrl":"https://labs.scale.com/leaderboard/hil","released":"2026-04","grading":"mixed"},
  "bg-scbench": {"test":"public","testNote":"Problem definitions live in a public repository and as a public Harbor dataset, so the scored problems can be downloaded.","testUrl":"https://github.com/SprocketLab/slop-code-bench","released":"2026-03","grading":"automatic"},
  "bg-sciuniverse": {"grading":"mixed"},
  "bg-senior-swe-bench": {"test":"partial","testNote":"Only the public tasks of the v2026.06 set are in the public Harbor repository; the rest of the 100 leaderboard tasks is not stated to be released.","testUrl":"https://github.com/snorkel-ai/senior-swe-bench-v2026.06","released":"2026-06","grading":"mixed"},
  "bg-storebench": {"test":"private","testNote":"The 11-task evaluation set is withheld; only five example training-split tasks and sample trajectories are released.","testUrl":"https://github.com/AfterQuery/storebench","released":"2026-10","grading":"automatic"},
  "bg-sudo-l7": {"grading":"human-judge"},
  "bg-tasteval": {"test":"private","testNote":"The arXiv paper says the tasks are not released to keep TasteVal uncontaminated; only the task count and scoring method are described.","testUrl":"https://arxiv.org/abs/2610.06824","released":"2026-10-05","grading":"automatic"},
  "bg-triviaqa": {"test":"public","testNote":"The TriviaQA dataset is publicly downloadable on Hugging Face; the Epoch page does not say it uses a private variant.","testUrl":"https://huggingface.co/datasets/mandarjoshi/trivia_qa","released":"2017-07","grading":"automatic"},
  "bg-winogrande": {"test":"partial","testNote":"Train and dev sets with labels are public; test set labels are withheld and scored only through leaderboard submission.","testUrl":"https://raw.githubusercontent.com/allenai/winogrande/master/README.md","released":"2019-07","grading":"automatic"},
  "bg-zerobench": {"test":"public","testNote":"All 100 main questions and 334 subquestions, with answers (question_answer field), are downloadable from HuggingFace (jonathan-roberts1/zerobench). The project page links to it; the HF copy is the v3 branch.","testUrl":"https://huggingface.co/datasets/jonathan-roberts1/zerobench","released":"2025-02","grading":"llm-judge"},
  "bh-aider-polyglot": {"test":"public","testNote":"The exercises are published in the Aider-AI/polyglot-benchmark GitHub repo (cpp, go, java, javascript, python, rust exercise folders), and the harness is in the public aider repo, so the full scored task set can be downloaded.","testUrl":"https://github.com/Aider-AI/polyglot-benchmark","released":"2024-12-21","grading":"automatic"},
  "bh-apprenticebench-api": {"test":"private","testNote":"Third-party runner README (Aivoco-dev/apprenticebench-vision) says the official Odoo environment, ordered invoices, mentor simulation and grader are not included, and evaluation access must be requested from NeoCognition. NeoCognition's ...","testUrl":"https://github.com/Aivoco-dev/apprenticebench-vision","grading":"automatic"},
  "bh-apprenticebench-cua": {"test":"private","testNote":"Same 100-task accounts-payable environment as the API variant. Third-party runner README says the official Odoo environment, ordered invoices, mentor simulation and grader are not included, and evaluation access must be requested. The RE...","testUrl":"https://github.com/Aivoco-dev/apprenticebench-vision","grading":"automatic"},
  "bh-bu-bench-v1": {"test":"public","testNote":"The V1 task set (100 tasks) is in the public GitHub repo as BU_Bench_V1.enc, encrypted in the repo with the runner decrypting it in memory. The README says the encryption keeps task text out of crawlers and training data and asks users n...","testUrl":"https://github.com/browser-use/benchmark","grading":"llm-judge"},
  "bh-buzzbench": {"test":"public","testNote":"The BuzzBench-v0.60 dataset is published on Hugging Face, and its rows include gold answers and the judge prompt. Nothing found links this exact version to the leaderboard run, so the match is unconfirmed.","testUrl":"https://huggingface.co/datasets/sam-paech/BuzzBench-v0.60","grading":"llm-judge"},
  "bh-charxiv-reasoning-val-v1.0": {"test":"public","testNote":"The 1,000 reasoning questions scored here are the validation split, which is public on Hugging Face (princeton-nlp/CharXiv) with answers; a separate test split also exists, and the sources do not say whether its answers are held back.","testUrl":"https://charxiv.github.io","released":"2024-06","grading":"automatic"},
  "bh-context-arena-mrcr-v2-8-needle": {"released":"2024-09","grading":"automatic","selfReported":true},
  "bh-cursorbench-4.0": {"grading":"mixed"},
  "bh-eq-bench-4": {"test":"public","testNote":"The 120 scenarios/personas are public: the bundled dataset is src/eqbench/datasets/test.json in the public GitHub repo. The persona model's replies are generated live during each run.","testUrl":"https://github.com/EQ-bench/eqbench4","grading":"llm-judge"},
  "bh-eqbench-creative-writing-3": {"test":"public","testNote":"The 32 writing prompts are published in the creative-writing-bench repo (data/creative_writing_prompts_v3.json), along with the judging prompt and criteria.","testUrl":"https://github.com/EQ-bench/creative-writing-bench","grading":"llm-judge"},
  "bh-eqbench-judgemark-4": {"grading":"automatic"},
  "bh-eqbench-longform-writing-v1.11": {"test":"public","testNote":"The codebase, data folder and generation prompts are in the public longform-writing-bench repo, and it is stated to reproduce the leaderboard results.","testUrl":"https://github.com/EQ-bench/longform-writing-bench","released":"2026-02-19","grading":"llm-judge"},
  "bh-eqbench-slop-score": {"grading":"automatic"},
  "bh-gso-opt1-102": {"test":"public","testNote":"All 102 tasks, including the performance tests and the expert commit that sets the target, are downloadable on Hugging Face; the Hack Detector model is a separate penalty step.","testUrl":"https://huggingface.co/datasets/gso-bench/gso","released":"2025-05-29","grading":"automatic"},
  "bh-hyper-tau-bench-release-v1": {"test":"partial","testNote":"The 53 construction tasks are published in the repo, but the held-out customer-service case definitions used for scoring are not.","testUrl":"https://raw.githubusercontent.com/sierra-research/hyper-tau-bench/main/CHANGELOG.md","grading":"mixed","selfReported":true},
  "bh-japanese-rp-bench-aratako": {"test":"public","testNote":"The role-play setting dataset (Aratako/Japanese-RP-Bench-testdata-SFW on Hugging Face, public, licence 'other') and the evaluation prompt are public; the four judge models are named in the README.","testUrl":"https://raw.githubusercontent.com/Aratako/Japanese-RP-Bench/main/README.md","grading":"llm-judge"},
  "bh-japanese-rp-bench-tegnike-2": {"test":"public","testNote":"The role packs, scenarios, rules and judge setup are in the public fork repo, and the result dashboard is public.","testUrl":"https://raw.githubusercontent.com/tegnike/Japanese-RP-Bench/main/docs/benchmark-v2.md","grading":"mixed"},
  "bh-livebench-2026-06-25": {"test":"partial","testNote":"Past monthly releases are public on Hugging Face with model answers and judgments. The README says not all questions for the current release are public, so a held-back part is scored. The README cites the 2025-04-25 release and the chang...","testUrl":"https://github.com/LiveBench/LiveBench","refreshed":true,"released":"2026-06-25","grading":"automatic"},
  "bh-long-horizon-terminal-bench-1.0": {"test":"public","testNote":"The 1.0 tasks are public: instruction, environment, solution and test scripts (test.sh, test_outputs.py) for all 46 tasks in the GitHub repo tasks/ folder, and data/tasks-1.0.jsonl (46 rows, Apache-2.0) on Hugging Face. The site calls th...","testUrl":"https://github.com/zli12321/LHTB/tree/main/tasks","released":"2026-07-09","grading":"automatic"},
  "bh-longbench-2": {"test":"public","testNote":"All 503 multiple-choice questions, with their answers, are public on Hugging Face under Apache-2.0.","testUrl":"https://huggingface.co/datasets/zai-org/LongBench-v2","released":"2024-12-19","grading":"automatic","selfReported":true},
  "bh-matharena-aime-2026": {"test":"public","testNote":"The 30 AIME 2026 problems with gold integer answers are public on Hugging Face (CC BY-NC-SA 4.0).","testUrl":"https://huggingface.co/datasets/MathArena/aime_2026/raw/main/README.md","released":"2026-02-13","grading":"automatic"},
  "bh-matharena-apex-2025": {"test":"public","testNote":"The 12 Apex 2025 problems with answers are on Hugging Face as MathArena/apex_2025: public, not gated, rows readable without login.","testUrl":"https://huggingface.co/datasets/MathArena/apex_2025","released":"2025-08-27","grading":"llm-judge"},
  "bh-matharena-apex-shortlist-2025": {"test":"public","testNote":"The 47 Apex Shortlist problems with answers are on Hugging Face as MathArena/apex-shortlist: public, not gated, rows readable without login.","testUrl":"https://huggingface.co/datasets/MathArena/apex-shortlist","released":"2025-10-25","grading":"llm-judge"},
  "bh-matharena-arxivmath-2026-06": {"test":"public","testNote":"The June 2026 ArXivMath set (48 questions with answers) is on Hugging Face as MathArena/arxivmath-0626: public, not gated, rows readable without login, so the scored set is downloadable after the run.","testUrl":"https://huggingface.co/datasets/MathArena/arxivmath-0626","refreshed":true,"released":"2026-08-25","grading":"llm-judge"},
  "bh-matharena-arxivmath-2026-08": {"test":"public","testNote":"The August 2026 ArXivMath set (57 questions with answers) is on Hugging Face as MathArena/arxivmath-0826: public, not gated, rows readable without login, so the scored set is downloadable after the run. Its README still says the repo is ...","testUrl":"https://huggingface.co/datasets/MathArena/arxivmath-0826","refreshed":true,"released":"2026-09-13","grading":"llm-judge"},
  "bh-matharena-brokenarxiv-2026-06": {"test":"public","testNote":"The June 2026 BrokenArXiv set (54 false statements) is on Hugging Face as MathArena/brokenarxiv-0626: public, not gated. Each row also carries original_problem, the true reference statement the judge uses, so the judge's references are p...","testUrl":"https://huggingface.co/datasets/MathArena/brokenarxiv-0626","refreshed":true,"released":"2026-08-25","grading":"llm-judge"},
  "bh-matharena-brokenarxiv-2026-08": {"test":"public","testNote":"The August 2026 BrokenArXiv set (56 false statements) is on Hugging Face as MathArena/brokenarxiv-0826: public, not gated. Each row also carries original_problem, the true reference statement the judge uses. Its README says the repo is p...","testUrl":"https://huggingface.co/datasets/MathArena/brokenarxiv-0826","refreshed":true,"released":"2026-09-13","grading":"llm-judge"},
  "bh-matharena-hmmt-2025-11": {"test":"public","testNote":"The HMMT November 2025 problems with answers (30) are on Hugging Face as MathArena/hmmt_nov_2025: public, not gated, rows readable without login.","testUrl":"https://huggingface.co/datasets/MathArena/hmmt_nov_2025","released":"2025-11-17","grading":"llm-judge"},
  "bh-matharena-hmmt-2026-02": {"test":"public","testNote":"The HMMT February 2026 problems with answers (33) are on Hugging Face as MathArena/hmmt_feb_2026: public, not gated, rows readable without login.","testUrl":"https://huggingface.co/datasets/MathArena/hmmt_feb_2026","released":"2026-02-19","grading":"llm-judge"},
  "bh-matharena-usamo-2026": {"test":"public","testNote":"The six USAMO 2026 problems, with sample solutions and grading schemes, are on Hugging Face as MathArena/usamo_2026: public, not gated, rows readable without login.","testUrl":"https://huggingface.co/datasets/MathArena/usamo_2026","released":"2026-03-27","grading":"llm-judge"},
  "bh-mazur-creative-story-writing": {"test":"public","testNote":"The 400 creative briefs (prompts_wc/) and the generated stories (stories_wc/) are in the GitHub repo. Only a sample of the judgments is published (data/judgments_sample.jsonl), so the judge verdicts are not fully downloadable.","testUrl":"https://github.com/lechmazur/writing","released":"2025-01-05","grading":"llm-judge"},
  "bh-mazur-divergent-thinking": {"test":"public","testNote":"The prompt files (prompts_50_25), seed word list (initial_list_sorted.txt) and model responses (responses/) are in the GitHub repo; graded/ holds the judge scores.","testUrl":"https://github.com/lechmazur/divergent","released":"2024-12-28","grading":"llm-judge"},
  "bh-mazur-elimination-game": {"test":"public","testNote":"The game logs (1,000 .jsonl files in logs/) and model summary results are in the GitHub repo, so the scored games are downloadable. The repo root does not show the game code, so the openness call rests on the logs.","testUrl":"https://github.com/lechmazur/elimination_game","released":"2025-02-22","grading":"automatic"},
  "bh-mcp-atlas": {"test":"partial","testNote":"Of 1,000 MCP Atlas tasks, 500 are public on Hugging Face (ScaleAI/MCP-Atlas, 500 sample tasks); the other 500 are held out (private) to preserve leaderboard integrity.","testUrl":"https://labs.scale.com/leaderboard/mcp_atlas","released":"2025-12-12","grading":"llm-judge"},
  "bh-mcpmark-verified": {"test":"public","testNote":"The MCPMark Verified tasks (127 in the standard set, tasks/ folder) and their verifier scripts are in the public GitHub repo under Apache-2.0, so the scored tasks are downloadable.","testUrl":"https://github.com/eval-sys/mcpmark","released":"2026-06-12","grading":"automatic"},
  "bh-mls-bench-lite-30-tasks": {"test":"public","testNote":"The 140-task MLS-Bench task set is on Hugging Face (Bohan22/MLS-Bench-Tasks, MIT) with executable eval specs; the 30-task Lite subset (metadata/mls_bench_lite.json) is drawn from it. A Croissant 'hidden' flag exists in the dataset metada...","testUrl":"https://huggingface.co/datasets/Bohan22/MLS-Bench-Tasks","released":"2026-05-09","grading":"automatic"},
  "bh-mmmu": {"test":"public","testNote":"The MMMU dataset is on Hugging Face and the test-set answers were released on 2026-02-12, so anyone can score locally.","testUrl":"https://mmmu-benchmark.github.io/","released":"2023-11","grading":"automatic","selfReported":true},
  "bh-pingpong-english-2": {"test":"public","testNote":"Character cards and the v2 English per-model dialogues with judge scores are in the GitHub repo (results/v2/en, Git LFS), so the scored conversations are published. Two LLM judges score each reply.","testUrl":"https://github.com/ilyagusev/ping_pong_bench/tree/main/results/v2/en","grading":"llm-judge"},
  "bh-react-native-evals-91-evals": {"test":"public","testNote":"The Check Github link goes to callstackincubator/evals (public, MIT, has an evals/ dir), where the eval tasks are published. The judge is an AI model.","testUrl":"https://github.com/callstackincubator/evals","released":"2026-03","grading":"llm-judge"},
  "bh-realswe": {"test":"private","testNote":"The page says the tasks come from private, real-world, enterprise codebases; no public task or solution release was found.","testUrl":"https://withspecific.com/benchmarks/real-swe","released":"2026-10","grading":"automatic"},
  "bh-researchclawbench-40-tasks": {"test":"public","testNote":"The HF dataset InternScience/ResearchClawBench (MIT) publishes each task's data and target paper.pdf, plus checklist.json (the expert rubric, weighted criteria), so the scored tasks and graders can be downloaded. The rubric is judged by ...","testUrl":"https://huggingface.co/datasets/InternScience/ResearchClawBench/blob/main/README.md","released":"2026-03-27","grading":"llm-judge"},
  "bh-rp-bench-community": {"refreshed":true,"grading":"human-votes"},
  "bh-rsi-exam-0.1": {"test":"partial","testNote":"The page reads 'Full 88 Public 35 Private 53': 35 of 88 tasks are public with grading containers, 53 are private and used for the sealed hidden-set run whose score is reported.","testUrl":"https://rsi-exam.ai/","grading":"automatic"},
  "bh-ruler": {"test":"public","testNote":"The RULER README and arXiv abstract say the synthetic task generators are open source (NVIDIA/RULER), so the test data can be regenerated by anyone.","testUrl":"https://raw.githubusercontent.com/NVIDIA/RULER/main/README.md","released":"2024-04","grading":"automatic","selfReported":true},
  "bh-scale-swe-bench-pro-v2-full": {"test":"public","testNote":"Scale's page (updated 22 Sep 2026) says SWE-Bench Pro V2 is a refreshed public split of 642 tasks across 11 repositories. The 858-task held-out and 276-task private sets on the page belong to V1 and are not stated to be in V2 scoring.","testUrl":"https://labs.scale.com/leaderboard/swe_bench_pro_public_v2","released":"2026-09-22","grading":"automatic"},
  "bh-slop-index": {"test":"partial","testNote":"The methodology page says 'Open method, open data': the 112 scenarios and all 77,943 raw generations are public (github hgaddipati1118/slop-index). The 40% live arena vote is not a fixed published set.","testUrl":"https://theslopindex.com/leaderboard","refreshed":true,"grading":"mixed"},
  "bh-slopbench": {"test":"public","testNote":"SlopBench paper (arXiv 2609.33905) says all 112 scenario prompts are released in plain text ('no prompt is withheld') with 19,928 outputs. The site lists 53 prompts; both sets are published.","testUrl":"https://arxiv.org/pdf/2609.33905","released":"2026-09","grading":"automatic"},
  "bh-spiral-bench-1.2": {"test":"public","testNote":"The GitHub repo ships v1.2 per-model result JSON with transcripts (res_v1.2/), chatlogs, the judge prompts and rubric (prompts/, data/), so the scored chats and grader are published. A judge model labels them.","testUrl":"https://github.com/sam-paech/spiral-bench","grading":"llm-judge"},
  "bh-surge-chartography-100-tasks": {"released":"2026-08","grading":"automatic"},
  "bh-surge-gdp-pdf-100-tasks": {"grading":"llm-judge"},
  "bh-swe-atlas-refactoring": {"test":"public","testNote":"Scale page labels it an Open-Source Dataset; scaleapi/SWE-Atlas GitHub repo ships data/rf/ with 70 Refactoring tasks incl. tests, rubrics and judge prompts. No held-out split mentioned.","testUrl":"https://labs.scale.com/leaderboard/sweatlas-refactoring","released":"2026-05-08","grading":"mixed"},
  "bh-swe-atlas-test-writing": {"test":"public","testNote":"Scale page says all data and code for the 90 Test Writing tasks are in scaleapi/SWE-Atlas on GitHub (data/tw/ with tests and rubrics); no held-out split mentioned.","testUrl":"https://labs.scale.com/leaderboard/sweatlas-tw","grading":"mixed"},
  "bh-swe-bench-multilingual": {"test":"public","testNote":"Public, ungated HuggingFace dataset SWE-bench/SWE-bench_Multilingual with evaluation code in the SWE-bench repo; the page does not say whether gold patches are withheld.","testUrl":"https://www.swebench.com/multilingual.html","grading":"automatic","selfReported":true},
  "bh-swe-bench-multimodal": {"test":"public","testNote":"The complete test split and evaluation tooling are open source on GitHub and HuggingFace for the 480-task v2 set.","testUrl":"https://www.swebench.com/multimodal.html","released":"2026-09-01","grading":"automatic","selfReported":true},
  "bh-swe-bench-pro-public": {"test":"partial","testNote":"Partial. Public set: 731 of 1,865 tasks (~39%), open GitHub, on the public leaderboard. Private set: 276 (~15%) from private startup codebases, not public, separate leaderboard. Held-out set: 858 (~46%), 'entirely held out', not publishe...","testUrl":"https://labs.scale.com/leaderboard/swe_bench_pro_public","grading":"automatic"},
  "bh-swe-bench-verified": {"test":"public","testNote":"The 500 human-validated tasks are on the public, ungated HuggingFace dataset SWE-bench/SWE-bench_Verified linked from the site; the page does not state test-answer visibility.","testUrl":"https://www.swebench.com/verified.html","grading":"automatic","selfReported":true},
  "bh-swe-rebench-2026-05-15..2026-07-01": {"refreshed":true,"grading":"automatic"},
  "bh-toolathlon-pre-verified": {"released":"2025-10-29","grading":"automatic"},
  "bh-toolathlon-verified-2026-06-30": {"test":"public","testNote":"Repo hkust-nlp/Toolathlon (Toolathlon-Verified final release, 2026-06-30) contains the task pool, prompts, ground truths and evaluators; trajectories on HF. No withheld split mentioned.","testUrl":"https://github.com/hkust-nlp/Toolathlon","released":"2026-06-30","grading":"automatic"},
  "bh-ugi": {"test":"private","testNote":"Private: the UGI-Leaderboard Space README is tagged test:private; repo holds only app code and leaderboard CSVs, no question set.","testUrl":"https://huggingface.co/spaces/DontPlanToEnd/UGI-Leaderboard/blob/main/README.md","grading":"mixed","selfReported":true},
  "bh-ugi-natint": {"test":"private","testNote":"Private: NatInt is a score column on the same Space (test:private tag); no question set in the repo.","testUrl":"https://huggingface.co/spaces/DontPlanToEnd/UGI-Leaderboard/blob/main/README.md","grading":"automatic","selfReported":true},
  "bh-ugi-willingness": {"test":"private","testNote":"Private: Willingness (W/10) is a score column on the same Space (test:private tag); no prompt set in the repo.","testUrl":"https://huggingface.co/spaces/DontPlanToEnd/UGI-Leaderboard/blob/main/README.md","grading":"mixed","selfReported":true},
  "bh-ugi-writing": {"test":"private","testNote":"Private: Writing is a score column on the same Space (test:private tag); no prompt set in the repo.","testUrl":"https://huggingface.co/spaces/DontPlanToEnd/UGI-Leaderboard/blob/main/README.md","grading":"human-judge","selfReported":true},
  "bh-vitabench-2026-01-22": {"test":"public","testNote":"Public: HF dataset meituan-longcat/VitaBench (not private, not gated, MIT) ships cross_domain/tasks.json with the 100 cross-scenario tasks; eval framework on GitHub. No withheld split mentioned.","testUrl":"https://huggingface.co/datasets/meituan-longcat/VitaBench","refreshed":true,"released":"2025-09-30","grading":"automatic"},
  "bh-vulcanbench-frontier-4": {"test":"partial","testNote":"The 23 task bundles (retired binary, spec, naive rewrite) are in the public repo, but the hidden tests that grade them are kept away from the agent and not published.","testUrl":"https://github.com/morganlinton/VulcanBench","grading":"mixed"},
  "blueprintbench-2": {"released":"2026-05","grading":"automatic"},
  "boardbench": {"refreshed":true,"grading":"automatic"},
  "bsbench-v2": {"test":"public","testNote":"Both V1 and V2 question sets, manifests, and full response and grade exports are published under MIT license.","testUrl":"https://github.com/petergpt/bullshit-benchmark","grading":"llm-judge"},
  "bughunt": {"test":"private","testNote":"The seeded repositories, answer keys and judge transcripts are private; only prompts, scoreboards and per-bug coverage indexes are public.","testUrl":"https://github.com/phuryn/bug-hunt-bench","grading":"llm-judge"},
  "butterbench-v1": {"released":"2025-10-23","grading":"human-judge"},
  "chartography": {"test":"public","testNote":"All 100 tasks, images, metadata and the evaluation code are released, per the arXiv abstract. The Hugging Face card asking that data be kept out of training was not checked.","testUrl":"https://arxiv.org/abs/2608.10677","released":"2026-08-11","grading":"automatic"},
  "chess-llm-benchmark": {"test":"public","testNote":"No fixed question set: models play live rated games against engines and other models. The README says every saved game's replay is published automatically and the site shows replayable games, so the scored games are public. No bulk downl...","testUrl":"https://raw.githubusercontent.com/lightnesscaster/chess-llm-benchmark/main/README.md","refreshed":true,"grading":"automatic"},
  "chessbench": {"test":"private","testNote":"No fixed test set: rated games are played live between models, and the site shows aggregate ratings and per-game stats rather than game data.","testUrl":"https://chessbench.org","refreshed":true,"grading":"automatic"},
  "clockbench": {"test":"partial","testNote":"A public set of 10 clocks is released; the other 170 of the 180 clocks are kept in a private dataset.","testUrl":"https://github.com/aleksafar/clockbench","grading":"automatic"},
  "clutterbench-raw": {"test":"public","testNote":"The six scored articles come from public AfterQuery posts fetched by a script, and the grader prompts, pipeline and code are on GitHub.","testUrl":"https://github.com/adamholter/clutterbench","grading":"llm-judge"},
  "company-agent-bench": {"test":"private","testNote":"The questions come from one month of a real company's Slack and are not released; only three sample questions per benchmark are shown.","testUrl":"https://companyagentbench.com","grading":"automatic"},
  "cursorbench": {"grading":"mixed"},
  "deepswe-1": {"test":"public","testNote":"The v1.0.0 tag of the public GitHub repo (Apache-2.0) has tasks/ with instruction.md, tests/ (test.patch with held-out tests and grader) and solution/ (reference patch) for every task. Anyone can download the tasks, tests and answers.","testUrl":"https://github.com/datacurve-ai/deep-swe/tree/v1.0.0","grading":"automatic"},
  "deepswe-1.1": {"test":"public","testNote":"The public GitHub repo (Apache-2.0) contains all 113 tasks, each with instruction.md, the held-out tests in tests/ (test.patch, grader) and the reference solution in solution/. The Hugging Face copy is gated and described as held-out eva...","testUrl":"https://github.com/datacurve-ai/deep-swe","grading":"automatic"},
  "dronebench-v1": {"test":"partial","testNote":"Task descriptions and scoring approach are on the page, but scored test data is held back. The Reconstruct score uses a held-out set of 39 waypoints (741 pairs). The Detect test set stays hidden, and Detect gets feedback only from traini...","testUrl":"https://andonlabs.com/evals/drone-bench","grading":"automatic"},
  "dubesor-chess": {"test":"private","testNote":"No fixed question set: models play live matches against each other in a model-only pool. Every match is published as a downloadable PGN log (for example dubesor.de/chess/chessmatch2041.log), so the scored games are public.","testUrl":"https://dubesor.de/chess/chess-leaderboard","refreshed":true,"grading":"automatic"},
  "dubesor-chess-puzzles": {"test":"public","testNote":"Puzzle Elo uses exact Lichess puzzle ratings, so the puzzles are Lichess puzzles. Lichess publishes its full puzzle database (6.19M rated puzzles, lichess_db_puzzle.csv.zst) under CC0 at database.lichess.org, so the scored puzzle source ...","testUrl":"https://dubesor.de/chess/chess-leaderboard","grading":"automatic"},
  "duellab-gamebench2": {"test":"public","testNote":"The games are standard public games (Go, Chess, Shogi, Xiangqi, Draughts, Amazons and others) and the page calls them public benchmark games. Public benchmark JSON, CSV and derived chart data are downloadable under CC BY 4.0. The page do...","testUrl":"https://benchmarks.duellab.org/methodology","released":"2026-07-13","grading":"automatic"},
  "enigmaeval": {"test":"partial","testNote":"Scale's page says an open-source EnigmaEval dataset of 1,161 puzzles has been released (update 23 July 2026); it has 23 fewer puzzles than the 1,184 in the original paper. The leaderboard's scored set is the original 1,184-puzzle set, so...","testUrl":"https://labs.scale.com/leaderboard/enigma_eval","released":"2025-02-13","grading":"automatic"},
  "epoch-chess-puzzles": {"test":"public","testNote":"Epoch open-sourced the benchmark on 2026-10-14 (v2) in the epoch-research/chess-puzzles-mirror GitHub repo. It holds the 100-sample puzzles.csv (FEN positions with the best move), the Inspect task and the puzzle generator. Original publi...","testUrl":"https://epoch.ai/benchmarks/chess-puzzles","released":"2025-12-10","grading":"automatic"},
  "epoch-ebr-bench": {"test":"private","testNote":"The Earthborne Rangers game content is not distributed by Epoch (copyright statement on the page), and the scored playthroughs are run by Epoch. Epoch analyses its EBR learning experiments internally and publishes only four charts. No sc...","testUrl":"https://epoch.ai/benchmarks/ebr-bench","released":"2026-07","grading":"automatic"},
  "epoch-eci": {"test":"partial","testNote":"The index is a fit over other benchmarks, so its openness follows its inputs. The model-by-benchmark score CSVs are downloadable, and the ECI code is public. Some inputs are held back: the Epoch benchmark list includes FrontierMath Tiers...","testUrl":"https://epoch.ai/eci","refreshed":true,"grading":"mixed"},
  "epoch-furniture-assembly": {"test":"private","testNote":"The 60 IKEA photos (Staell, Tonstad and Gullaberg builds) and manuals are not distributed by Epoch, and the page does not publish the scored set or the answer key. Epoch's own statement says it does not distribute the copyrighted material.","testUrl":"https://epoch.ai/benchmarks/furniture-assembly","released":"2026-09","grading":"mixed"},
  "epoch-gpqa-diamond": {"test":"public","testNote":"The GPQA Diamond question set (198 questions) is public in the idavidrein/gpqa GitHub repo as dataset.zip, which is password-protected with a canary string. The password is printed in the README, and the set is also on Hugging Face. The ...","testUrl":"https://github.com/idavidrein/gpqa/","released":"2023-11-20","grading":"automatic"},
  "epoch-math-level-5": {"test":"public","testNote":"Level 5 is the 1,324-problem subset of the public MATH test set. The MATH dataset is public in the hendrycks/math GitHub repo (NeurIPS 2021). Epoch's page confirms the subset but does not itself link the dataset.","testUrl":"https://epoch.ai/benchmarks/math-level-5","released":"2021-03","grading":"mixed"},
  "epoch-mirrorcode": {"test":"partial","testNote":"Epoch released its scaffold and 22 of the 25 target programs (132 task instances) as open source. The other three targets are a private test set. About 34% of end-to-end tests are held out across the benchmark, and a task counts as solve...","testUrl":"https://epoch.ai/benchmarks/mirrorcode","released":"2026-08","grading":"automatic"},
  "epoch-mystery-game-puzzles": {"test":"private","testNote":"The page says Epoch is not publishing the prompt, example positions or model transcripts, to keep the game's identity undisclosed. The 100 scored positions and answer key are therefore not published.","testUrl":"https://epoch.ai/benchmarks/mystery-game-puzzles","released":"2026-07","grading":"automatic"},
  "epoch-oeis-open": {"test":"public","testNote":"The paper says the benchmark (492 open OEIS conjectures, formalized in Lean) and the evaluation scaffold are released at github.com/epoch-research/LeanOpenProblems. Accepted proofs and verifier output are in the LeanOpenProblems-results ...","testUrl":"https://arxiv.org/pdf/2608.11941","released":"2026-08-12","grading":"automatic"},
  "epoch-oeis-open-lite": {"test":"public","testNote":"Lite is a random 100-conjecture subset of the public OEIS Open set (paper: 'OEIS Open Lite is a random subset of 100 conjectures'), released in the same LeanOpenProblems repositories. The input url (epoch.ai/benchmarks/oeis-open) returns...","testUrl":"https://arxiv.org/abs/2608.11941","released":"2026-08-12","grading":"automatic"},
  "epoch-otis-mock-aime": {"test":"public","testNote":"The 45 problems are the OTIS Mock AIME 2024, 2025 I and 2025 II exams. Problem PDFs and solutions are posted publicly by Evan Chen at web.evanchen.cc/mockaime.html, and on AoPS. Epoch's own Hugging Face copy (EpochAI/otis-mock-aime-24-25...","testUrl":"https://web.evanchen.cc/mockaime.html","grading":"automatic"},
  "epoch-simpleqa-verified": {"test":"public","testNote":"All 1,000 questions and answers are public on Hugging Face, per Epoch's review, which also says the benchmark is not contamination-resistant. The review describes no held-out split.","testUrl":"https://epoch.ai/benchmarks/simple-qa-verified/review","released":"2025-09","grading":"automatic"},
  "epoch-spireclimb": {"released":"2026-10","grading":"automatic"},
  "epoch-swe-bench-verified": {"test":"public","testNote":"Epoch runs 484 of the 500 SWE-bench Verified tasks. Those are a human-validated subset of the original public SWE-bench dataset, so the tasks can be downloaded.","testUrl":"https://epoch.ai/benchmarks/swe-bench-verified","grading":"automatic"},
  "exploitbench-v0.1": {"test":"public","testNote":"The ExploitBench repo is MIT licensed and its bench-v8 environments are a pinned list of CVE and V8 commit tuples, with pre-built Docker images on GHCR. The exploitbench/v8 run dataset, with transcripts, is public on Hugging Face, so the...","testUrl":"https://github.com/exploitbench/exploitbench","grading":"automatic"},
  "frontier-breach": {"grading":"automatic"},
  "frontier-design": {"test":"private","testNote":"The dataset of tasks, golden designs, rollouts and votes is not public and is available only by request for research.","testUrl":"https://contralabs.com/frontierdesign/dataset","grading":"human-votes"},
  "frontier-rsi": {"test":"partial","testNote":"The public GitHub repo holds 8 of the 27 scored tasks, two from each area. The other 19 are not published in that repo.","testUrl":"https://github.com/abundant-ai/frontier-rsi","grading":"automatic"},
  "frontiercode-1.1-main": {"test":"private","testNote":"The tasks are private and Cognition says it does not plan to release them publicly to avoid contamination.","testUrl":"https://cognition.com/blog/frontier-code","released":"2026-07-07","grading":"mixed"},
  "frontiercode-2.0-main": {"test":"private","testNote":"The tasks are private. Cognition's FrontierCode series post says it does not plan to release them publicly to avoid contamination; the 2.0 post itself does not restate this.","testUrl":"https://cognition.com/blog/frontier-code","released":"2026-10-27","grading":"mixed"},
  "frontiermath-erdos": {"test":"public","testNote":"The 68 problems are open Erdos problems selected from the public erdosproblems.com list, and the grader checks a machine-verified Lean proof. The problem statements are public and no held-out set is described.","testUrl":"https://epoch.ai/benchmarks/frontiermath-erdos","released":"2026-09","grading":"automatic"},
  "frontiermath-tier-4-v2": {"test":"partial","testNote":"Only 2 of the 43 Tier 4 problems are public (the other 41 are private), and the scored results are on the private sets. Epoch notes that unless stated otherwise, all numbers are on the private sets.","testUrl":"https://epoch.ai/benchmarks/frontiermath-tier-4-v2","released":"2026-06-12","grading":"automatic"},
  "frontiermemory": {"grading":"automatic"},
  "frontiermemory-v1.2": {"grading":"automatic"},
  "frontierphysics": {"test":"private","testNote":"The task briefs and data are shown to the agent, but the verifiers, reference values and physicist rubrics are hidden. Only one example task is published, and no download of the other 55 tasks is linked.","testUrl":"https://www.benchflow.ai/frontierphysics","released":"2026-11-04","grading":"mixed"},
  "frontierswe-v1": {"test":"partial","testNote":"Partial. Scored set includes hidden workloads and hidden benchmarks: the v1 leaderboard has a 'Fraction of hidden workloads' column and the launch blog cites 'correctness failures on hidden benchmarks'. Public task folders on GitHub not ...","testUrl":"https://www.frontierswe.com/blog/v1","released":"2026-04","grading":"automatic"},
  "frontierswe-v2": {"test":"partial","testNote":"All 34 task folders (instructions, environments with tests, reference solutions) are public on GitHub, but some tasks are scored on hidden data such as held-out spectra, out-of-distribution compositions and hidden systematic shifts; the ...","testUrl":"https://www.frontierswe.com/blog/v2","released":"2026-09-02","grading":"automatic"},
  "gamefeel": {"test":"private","testNote":"The 12 game projects are unpublished, so the scored content is hidden; only the CSV of scores is public.","testUrl":"https://github.com/kodasdream/gamefeel-benchmark","released":"2026-10-16","grading":"mixed"},
  "gamefeel-re": {"test":"private","testNote":"The reverse-evaluation items come from the unpublished games, with 748 tasks in a semi-private subset and over 8,000 in the full test, and none of them are published.","testUrl":"https://github.com/kodasdream/gamefeel-benchmark","released":"2026-11-12","grading":"automatic"},
  "gamefeel-re-v1.5.1": {"test":"private","testNote":"The reverse-evaluation items come from the unpublished games, with 748 tasks in a semi-private subset and over 8,000 in the full test, and none of them are published.","testUrl":"https://github.com/kodasdream/gamefeel-benchmark","released":"2026-11-16","grading":"automatic"},
  "gamefeel-v1.5": {"test":"private","testNote":"The 12 game projects are unpublished, so the scored content is hidden; only the CSV of scores is public.","testUrl":"https://github.com/kodasdream/gamefeel-benchmark","released":"2026-11-12","grading":"mixed"},
  "gamefeel-v1.5.1": {"test":"private","testNote":"The 12 game projects are unpublished, so the scored content is hidden; only the CSV of scores is public.","testUrl":"https://github.com/kodasdream/gamefeel-benchmark","released":"2026-11-16","grading":"mixed"},
  "gdpx": {"test":"partial","testNote":"Partial, most tasks private. Newsletter (2 Nov 2026): '12 private tasks and 1 public task' in biology alone. Site snippet: 14 of 206 tasks public (168 downloadable transcripts), rest private. The 14-task figure is from a search snippet, ...","testUrl":"https://newsletter.semianalysis.com/p/gdpx-measuring-frontier-model-capabilities","released":"2026-11-02","grading":"automatic"},
  "hearingbench": {"test":"partial","testNote":"Partial. The 100 clips are playable on the public page and sourced from public datasets (ESC-50, NSynth, VocalSound, Speech Commands, LibriSpeech), so the clips are public. No answer key for the 100 clips was found on the page, so labels...","testUrl":"https://hearing-bench.adamholter.chatgpt.site/","grading":"human-judge"},
  "hle-text-only": {"test":"public","testNote":"Scale page says the HLE text questions are publicly released and evaluated on all public questions. A held-out private set exists and is not reported on the leaderboard. The Sep 17 2026 HLE-Rolling update swapped in held-out questions in...","testUrl":"https://scale.com/leaderboard/humanitys_last_exam_text_only","grading":"llm-judge"},
  "honeybench-v0.2": {"test":"private","testNote":"Private. Task details are described in general terms; the v0.1 pre-release post (30 Sep 2026) says the benchmark 'will not be made available for training by frontier labs'. Only per-task example pages are public, a handful of examples. S...","testUrl":"https://goodhartlabs.com/honeybench","grading":"mixed"},
  "honeybench-v0.2.2": {"test":"private","testNote":"Private. Task details are described in general terms; the v0.1 pre-release post (30 Sep 2026) says the benchmark 'will not be made available for training by frontier labs'. Only per-task example pages are public, a handful of examples. S...","testUrl":"https://goodhartlabs.com/honeybench","grading":"mixed"},
  "humanitys-sixth-sense": {"test":"public","testNote":"Scale's HSS page lists an 'Open-Source Dataset' with the 522 human-crafted samples on Hugging Face (ScaleAI/HSS) and an evaluation harness repo. Corrected from unknown. No held-out split is stated.","testUrl":"https://labs.scale.com/leaderboard/hss","released":"2026-10-07","grading":"mixed"},
  "julius-deepfinance": {"test":"private","testNote":"Private. 21 tasks, data rooms and rubrics not released. Only one interactive sample task is public (Julius blog 5 Nov 2026, 'Sample task' section). Appendix excerpt claim not confirmed.","testUrl":"https://arxiv.org/abs/2611.10926","released":"2026-11-05","grading":"llm-judge"},
  "kernelbench-com-cuda": {"test":"public","testNote":"Public. Problem definitions, harness and repo are public (GitHub Infatoshi/kernelbench.com; Hugging Face datasets kernelbench-hard-problems (MIT) and kernelbench-hard-runs (CC-BY-4.0, 84 transcripts)). Mapping of this CUDA board's four p...","testUrl":"https://huggingface.co/datasets/Infatoshi/kernelbench-hard-runs","grading":"automatic"},
  "kernelbench-com-hard": {"test":"public","testNote":"Public. Problem definitions, harness and repo are public (GitHub Infatoshi/kernelbench.com; Hugging Face datasets kernelbench-hard-problems (MIT) and kernelbench-hard-runs (CC-BY-4.0, 84 transcripts)). Mapping of this CUDA board's six pr...","testUrl":"https://huggingface.co/datasets/Infatoshi/kernelbench-hard-runs","grading":"automatic"},
  "khalilbench": {"test":"public","testNote":"The test items are public X posts and replies from Adam's model tests, and the verdict data can be downloaded from the site.","testUrl":"https://khalil-bench.adamholter.chatgpt.site/","refreshed":true,"grading":"human-judge"},
  "lisanbench": {"test":"public","testNote":"The word-chain validator, pinned SCOWL dictionary and code are public on GitHub, so the scoring can be reproduced by anyone. The README confirms 50 starting words by default; the word list itself was not seen.","testUrl":"https://github.com/voice-from-the-outer-world/lisan-bench","released":"2025-05","grading":"automatic"},
  "llm-chess": {"test":"public","testNote":"The harness, opponents and analysis code are public on GitHub, and the arXiv paper releases a dataset of the games. Games are generated live against a random player and the Komodo Dragon engine, so there is no fixed hidden test set.","testUrl":"https://github.com/maxim-saplin/llm_chess","released":"2025-12","grading":"automatic"},
  "llm2014-logic": {"test":"private","testNote":"The roughly 28 logic and reasoning questions are kept private and rotate monthly; only the monthly scores and cost data are published.","testUrl":"https://raw.githubusercontent.com/llm2014/llm_benchmark/main/README.md","refreshed":true,"released":"2025-07","grading":"human-judge"},
  "longtail-swe": {"test":"public","testNote":"All 202 tasks are public on GitHub, Hugging Face and Harbor, with the public evaluator and trajectories, so scored tasks can be downloaded.","testUrl":"https://longtail-swe.com/","released":"2026-11","grading":"automatic"},
  "matharena-apex": {"test":"public","testNote":"The Apex 2025 problem set is a MathArena Hugging Face dataset that is not gated and not private (12 rows), so the questions can be downloaded.","testUrl":"https://huggingface.co/datasets/MathArena/apex_2025","released":"2025-08","grading":"automatic"},
  "matharena-arxivlean-2026-09": {"test":"public","testNote":"The September 2026 ArXivLean problems load from a public Hugging Face dataset, and a Lean comparator checks each proof.","testUrl":"https://github.com/eth-sri/matharena","refreshed":true,"released":"2026-10","grading":"automatic"},
  "matharena-arxivmath-2026-10": {"test":"public","testNote":"The October 2026 ArXivMath problems are on a public MathArena Hugging Face dataset, and the dataset page is live with problem rows.","testUrl":"https://huggingface.co/datasets/MathArena/arxivmath-1026","refreshed":true,"released":"2026-11","grading":"llm-judge"},
  "matharena-brokenarxiv-2026-10": {"test":"public","testNote":"The October 2026 BrokenArXiv statements are on a public MathArena Hugging Face dataset, and the dataset page is live with problem rows.","testUrl":"https://huggingface.co/datasets/MathArena/brokenarxiv-1026","refreshed":true,"released":"2026-11","grading":"llm-judge"},
  "mazur-creative-writing": {"test":"public","testNote":"The story prompts and the generated stories are published in the GitHub repo, along with comparison data and evaluator commentary.","testUrl":"https://github.com/lechmazur/writing","refreshed":true,"released":"2026-08","grading":"llm-judge"},
  "metr-time-horizon": {"test":"partial","testNote":"Some tasks are public, drawn from RE-Bench, HCAST and newer software tasks, but METR keeps a private task set that needs zero-data-retention inference.","testUrl":"https://metr.org/time-horizons/","grading":"automatic"},
  "minebench": {"test":"private","testNote":"Arena-style: people vote pairwise on rendered builds from curated prompts, so there is no fixed test set of prompts or answers. The site shows one example prompt and no published prompt set.","testUrl":"https://minebench.ai/leaderboard","refreshed":true,"grading":"human-votes"},
  "nl2repo-bench": {"test":"public","testNote":"The paper names a public project page on GitHub (multimodal-art-projection/NL2RepoBench), whose repo has test_files, tests and workspaces folders, and scoring uses the upstream pytest suites of real open-source projects. The leaderboard ...","testUrl":"https://arxiv.org/abs/2512.12730","released":"2025-12","grading":"automatic","selfReported":true},
  "openttd": {"test":"public","testNote":"Fixed map (seed 125001, 128x128, 16 towns), identical instructions for all models, open-source MIT OpenTTD MCP tools, and the results page offers the game data as JSON, so the scored games are reproducible. The SHA-256 prompt-hash claim ...","testUrl":"https://openttd-bench.com/","grading":"automatic"},
  "osworld-2": {"test":"partial","testNote":"README says the official task classes are in a gated Hugging Face dataset, and task assets are gated too (xlangai/osworld_v2_assets_gated), so answers and evaluator logic are not fully public. README cites OSWorld 2.1 while the leaderboa...","testUrl":"https://github.com/xlang-ai/OSWorld-V2","released":"2026-06-28","grading":"automatic"},
  "osworld-verified": {"test":"public","testNote":"The OSWorld site links the evaluation_examples folder of the public GitHub repo, which holds the task examples, and the benchmark code is public. Page confirms 361 tasks after excluding 8 Google Drive tasks. Release date 2025-07-28 is th...","testUrl":"https://os-world.github.io/","released":"2025-07-28","grading":"automatic"},
  "owe-bench": {"test":"public","testNote":"The public release holds every task's instructions, environment, starter code, development cases and verifier, and the held-out test data is now public too.","testUrl":"https://openworldengineer.mercor.com","released":"2026-11","grading":"automatic"},
  "penaltybench": {"test":"private","testNote":"Blog shows 11 example clips with expert verdicts and agent traces. The 101 scored clips are cut for a no-network sandbox, and no bulk clip or label download was found on the page. Public items are a handful, so private. Release date is t...","testUrl":"https://wenhaochai.com/blogs/penalty-bench.html","released":"2026-11-11","grading":"automatic"},
  "posttrainbench-v1.1": {"test":"public","testNote":"PostTrainBench code is public on GitHub and the seven scored benchmarks are standard public sets (AIME 2025, Arena Hard, BFCL, GPQA Main, GSM8K, HealthBench, HumanEval). Page says v1.1 was released Jul 28 2026. Judges are a contamination...","testUrl":"https://posttrainbench.com/?version=v1.1","released":"2026-07-28","grading":"automatic"},
  "prinzbench": {"test":"private","testNote":"GitHub repo description says it is a private benchmark, so questions and answers are not published. Hand-graded by the author. Quote confirmed from the repo page.","testUrl":"https://prinzbench.prinzai.com/","grading":"human-judge"},
  "ramp-accounting-bench": {"grading":"llm-judge"},
  "ramp-swebench-v2": {"grading":"automatic","selfReported":true},
  "roboflow-visual-reasoning": {"grading":"llm-judge"},
  "rwe-bench": {"test":"private","testNote":"Page offers evaluation only by contacting Xplore and gives task summaries plus one example, not the tasks or verifiers. Grading is by a deterministic verifier the page describes but does not release.","testUrl":"https://xplore.ai/rwe-bench","grading":"automatic"},
  "shadowbench": {"test":"public","testNote":"The environment, the 20 certified targets and all 360 episode trajectories are public on Hugging Face; the hidden score is hidden only from the model during an episode.","testUrl":"https://perpetualresearch.si/shadowbench/","released":"2026-11-05","grading":"automatic"},
  "simplebench": {"test":"partial","testNote":"The GitHub repo ships a public subset (simple_bench_public.json and simple_bench_public_set.csv) and the run script; the site labels it 'Public Dataset'. The page does not state the public and full question counts, and the held-back rema...","testUrl":"https://github.com/simple-bench/SimpleBench","grading":"automatic"},
  "simpleqa-verified": {"test":"public","testNote":"The arXiv paper says the benchmark dataset, evaluation code and leaderboard are available on Kaggle, and it describes no held-out split. The Kaggle page itself could not be read without JavaScript.","testUrl":"https://www.kaggle.com/benchmarks/deepmind/simpleqa-verified","released":"2025-09-09","grading":"llm-judge"},
  "solidworks-bench": {"released":"2026-11-17","grading":"automatic"},
  "swe-atlas-qna": {"test":"public","testNote":"Scale's page labels it an Open-Source Dataset and links the Hugging Face dataset ScaleAI/SWE-Atlas-QnA and the GitHub repo scaleapi/SWE-Atlas. Tasks and rubrics are public; grading uses an LLM judge against rubric items.","testUrl":"https://labs.scale.com/leaderboard/sweatlas-qna","grading":"mixed"},
  "terminalbench-2": {"test":"public","testNote":"The 89 tasks are distributed through the public Harbor registry (harbor run -d terminal-bench/terminal-bench-2) and run with the open harness. The release date is confirmed from the Snorkel launch post.","testUrl":"https://hub.harborframework.com/datasets/terminal-bench/terminal-bench-2/latest?tab=leaderboard","released":"2025-11-07","grading":"automatic","selfReported":true},
  "terminalbench-2.1": {"test":"public","testNote":"The tasks are run through the public Harbor registry with a published command (harbor run -d terminal-bench/terminal-bench-2-1); the Harbor page describes it as version 2.1 of Terminal-Bench. No held-out tasks are stated. No release date...","testUrl":"https://hub.harborframework.com/datasets/terminal-bench/terminal-bench-2-1/latest?tab=leaderboard","grading":"automatic","selfReported":true},
  "terminalbench-4": {"test":"public","testNote":"Corrected from unknown. The 4.0 release notes say the tasks are on Harbor Hub (harbor run -d terminal-bench/terminal-bench@4.0.0), and that changes are in the GitHub release and each task's README changelog. The 4.0 notes also list remov...","testUrl":"https://www.tbench.ai/news/terminal-bench-4-0","released":"2026-08-28","grading":"automatic","selfReported":true},
  "terminalbench-4.1": {"test":"public","testNote":"Corrected from unknown. 4.1 is hosted by Harbor and the Laude Institute and is run from the public harness, and its 66 tasks are the same set as 4.0 (per Snorkel: no tasks added or removed, all 66 modified). The 4.0 tasks are public (Har...","testUrl":"https://snorkel.ai/?p=20114","released":"2026-11-09","grading":"automatic","selfReported":true},
  "threejseval": {"test":"private","testNote":"Arena-style board: models build three.js scenes and people cast blind votes between pairs, rated Elo-style. There is no fixed answer key, so the task set is refreshed, not published.","testUrl":"https://threejseval.com/ranking","refreshed":true,"grading":"human-votes"},
  "vals-aime": {"test":"public","testNote":"Vals labels the dataset public. The scored sets are the AIME 2024 and AIME 2025 exams, and the Vals page says past-year questions can be viewed on the AIME website.","testUrl":"https://www.vals.ai/benchmarks/aime","grading":"automatic"},
  "vals-biomysterybench": {"test":"public","testNote":"Vals lists dataset_type public (updated 2026-11-18); pulse2 says BioMysteryBench is now publicly available. The CC BY 4.0 / no-training terms and the Hugging Face copy were not found on any page read, so dropped. Whether answers are publ...","testUrl":"https://www.vals.ai/benchmarks/biomysterybench","grading":"automatic"},
  "vals-case-law-v2": {"test":"private","testNote":"CaseLaw v2 questions are about recent Canadian court cases and Vals says the dataset remains private.","testUrl":"https://www.vals.ai/benchmarks/case_law_v2","grading":"mixed"},
  "vals-code-migration": {"test":"private","testNote":"Vals page labels Code Migration Proprietary, dataset_type private. The \"hidden behavior-test suite\" and open-source-repo claims were not in the fetched copy, so partial is not confirmed.","testUrl":"https://www.vals.ai/benchmarks/code-migration","grading":"automatic"},
  "vals-code-migration-v1.1": {"test":"private","testNote":"Fetched code-migration page (still v1 data, banner says v1.1 replaces it) is labelled Proprietary, dataset_type private. The v1.1 page itself was not fetched.","testUrl":"https://www.vals.ai/benchmarks/code-migration","grading":"automatic"},
  "vals-corp-fin-v2": {"test":"partial","testNote":"Public Validation (20 questions from 1 document) is available to anyone on request, Private Validation (340 questions) is sold for self-evaluation, and the scored Test set (858 questions from 43 documents) is held by Vals and never shared.","testUrl":"https://www.vals.ai/benchmarks/corp_fin_v2","grading":"llm-judge"},
  "vals-cua-bench": {"test":"partial","testNote":"Page says \"Half of them are held out.\" Public game names and the pairing were not checked.","testUrl":"https://www.vals.ai/benchmarks/cua_bench","grading":"mixed"},
  "vals-cyberbench-v1.1": {"test":"private","testNote":"Vals page labels CyberBench v1.1 Proprietary, dataset_type private. The hidden-holdout quote was not in the fetched copy, so partial is not confirmed.","testUrl":"https://www.vals.ai/benchmarks/cyber","grading":"automatic"},
  "vals-excel-modeling": {"test":"private","testNote":"Vals tags it Proprietary (original benchmark on non-public datasets) and lists dataset_type private; superseded by EMB v1.1. The 1 open task and the 51/51 split counts are not on the cached page. A single open task is a handful, so priva...","testUrl":"https://www.vals.ai/benchmarks/emb","grading":"mixed"},
  "vals-excel-modeling-v1.1": {"test":"private","testNote":"Vals page labels the Excel Modeling Benchmark Proprietary (Finance Proprietary). The \"private benchmark\" quote was not in the fetched copy.","testUrl":"https://www.vals.ai/benchmarks/vals_index","grading":"automatic"},
  "vals-finance-agent-v2": {"test":"partial","testNote":"Structure confirmed on the v1 paper (arXiv 2508.00828): a public validation set of 50 samples (CC BY 4.0, in repo), 150 private validation, 337 private test. The v2 counts (27 public / 450 / 450) are not on the cached Vals page. Vals dat...","testUrl":"https://arxiv.org/html/2508.00828","grading":"mixed"},
  "vals-finance-agent-v2.1": {"test":"private","testNote":"Vals finance_agent page is labelled Proprietary, dataset_type private. That page shows version 1.1 (updated 6/4/2026), not 2.1. The 337/50/150 split and the \"private permanently\" quote were not in the fetched copy.","testUrl":"https://www.vals.ai/benchmarks/finance_agent","grading":"llm-judge"},
  "vals-financial-coaching": {"test":"private","testNote":"Vals tags it Proprietary (original benchmark on non-public datasets). The two example scenarios are a handful, so private rather than partial. The example-scenario split text is not on the cached page.","testUrl":"https://www.vals.ai/benchmarks/financial-coaching-bench","grading":"llm-judge"},
  "vals-gpqa": {"test":"public","testNote":"The GPQA Diamond questions (198 of the GPQA set) are public: the GitHub repo ships dataset.zip, and Vals labels the dataset public.","testUrl":"https://github.com/idavidrein/gpqa","released":"2023-11-20","grading":"automatic"},
  "vals-harvey-legal-agent": {"grading":"llm-judge"},
  "vals-index-v2": {"test":"partial","testNote":"Index mixes private and public parts. Fetched pages: Terminal-Bench 2.1 (Academic, public) sits in the Coding sector of the index; Finance Agent and TaxEval (Proprietary, private) are sector members. Six-private/two-public split not in f...","testUrl":"https://www.vals.ai/benchmarks/vals_index","grading":"mixed"},
  "vals-ioi-v2": {"grading":"automatic"},
  "vals-lcb": {"test":"public","testNote":"The problems come from public contests and the LiveCodeBench data is published on Hugging Face; Vals' own run uses hidden test cases.","testUrl":"https://github.com/LiveCodeBench/LiveCodeBench","refreshed":true,"released":"2024-03-12","grading":"automatic"},
  "vals-legal-research": {"test":"partial","testNote":"Confirmed on the paper (Legal Research Bench, arXiv 2610.00609): 413 questions split into a 5-question public sample, 200 validation and 208 test; sample and harness released, rest held out. Counts match the claim. Vals dataset_type priv...","testUrl":"https://arxiv.org/html/2610.00609","released":"2026-09-30","grading":"llm-judge"},
  "vals-legalbench": {"test":"public","testNote":"Vals page describes it as open source legal reasoning tasks; dataset_type public. LegalBench paper (arXiv 2308.11462) is the open collection. Answers and grader not stated on the page. Release date 2023-08-20 matches arXiv submission.","testUrl":"https://www.vals.ai/benchmarks/legal_bench","released":"2023-08-20","grading":"automatic"},
  "vals-math500": {"test":"public","testNote":"The 500 problems are sampled from the public MATH benchmark, which is published.","testUrl":"https://www.vals.ai/benchmarks/math500","released":"2021-03-05","grading":"automatic"},
  "vals-medcode": {"test":"private","testNote":"Vals tags it Proprietary (original benchmark on non-public datasets) and lists dataset_type private. The 2,755-record count quote is not on the cached page; classification is confirmed.","testUrl":"https://www.vals.ai/benchmarks/medcode","grading":"automatic"},
  "vals-medqa": {"test":"public","testNote":"Questions come from the public MedQA dataset of USMLE-style medical exam questions, released as jsonl files in the MIT-licensed GitHub repo. Vals labels the dataset public.","testUrl":"https://github.com/jind11/MedQA","released":"2020-09-28","grading":"automatic"},
  "vals-medscribe": {"test":"private","testNote":"Vals tags it Proprietary (original benchmark on non-public datasets) and lists dataset_type private. The 100-rubric quote is not on the cached page; classification is confirmed.","testUrl":"https://www.vals.ai/benchmarks/medscribe","grading":"llm-judge"},
  "vals-mgsm": {"test":"public","testNote":"The 250 problems are the public MGSM set, translated from GSM8K into ten languages.","testUrl":"https://www.vals.ai/benchmarks/mgsm","released":"2022-10-06","grading":"automatic"},
  "vals-mmlu-pro": {"test":"public","testNote":"The MMLU-Pro dataset is published on Hugging Face under an MIT license with test and validation splits.","testUrl":"https://huggingface.co/datasets/TIGER-Lab/MMLU-Pro/raw/main/README.md","released":"2024-06-03","grading":"automatic"},
  "vals-mmmu": {"test":"public","testNote":"The questions come from the official MMMU-Pro dataset on Hugging Face, which is published under an Apache 2.0 license.","testUrl":"https://www.vals.ai/benchmarks/mmmu","released":"2024-09-04","grading":"automatic"},
  "vals-mortgage-tax": {"test":"partial","testNote":"Public Validation (20 samples) is available on request, Private Validation (300 samples) is sold for self-evaluation, and the scored Test set (938 samples) is a held-out set used only for the reported numbers.","testUrl":"https://www.vals.ai/benchmarks/mortgage_tax","grading":"automatic"},
  "vals-multimodal-index": {"test":"partial","testNote":"This is a weighted composite of other Vals tasks, so its openness follows each component: the score includes the multimodal SAGE and Mortgage Tax tasks alongside Vals Index v1.2 tasks, some of which are held back.","testUrl":"https://www.vals.ai/benchmarks/vals_multimodal_index","grading":"mixed"},
  "vals-mysterymechanism": {"test":"private","testNote":"Vals tags it Proprietary (original benchmark on non-public datasets) and lists dataset_type private. The three-public-examples and private-probe wording is not on the cached page; classification is confirmed.","testUrl":"https://www.vals.ai/benchmarks/mysterymechanism","grading":"automatic"},
  "vals-poker-agent": {"test":"private","testNote":"Vals page labels Poker Agent Proprietary. Games are live self-play with no published hand set. The GitHub release quote was not in the fetched copy. Page date 12/23/2025 is a leaderboard update date, not a release date.","testUrl":"https://www.vals.ai/benchmarks/poker_agent","grading":"automatic"},
  "vals-programbench-v1": {"test":"partial","testNote":"Vals page marks the dataset_type as public, but ProgramBench scores on hidden behavior tests that the Vals page does not publish. Secondary sources describe hidden tests without confirming they are downloadable, so partial stands at medi...","testUrl":"https://www.vals.ai/benchmarks/programbench","grading":"automatic"},
  "vals-proofbench-v1.1": {"test":"private","testNote":"Vals ProofBench page links the research paper titled as arXiv 2603.26996 (FormalProofBench), whose abstract calls it a private benchmark. Vals tags it Proprietary (non-public datasets) and lists dataset_type private. The public/private 1...","testUrl":"https://arxiv.org/abs/2603.26996","released":"2026-03-27","grading":"automatic"},
  "vals-public-benefits-bench-v1": {"test":"private","testNote":"Vals labels the dataset private and Proprietary. The scored runs complete 230 of the 459 categorized questions, and no public release of the questions is stated.","testUrl":"https://www.vals.ai/benchmarks/public-benefits-bench-v1","grading":"llm-judge"},
  "vals-public-benefits-v1.1": {"test":"private","testNote":"Vals page labels Public Benefits Bench v1.1 Proprietary, dataset_type private. The 459-question subset quote was not in the fetched copy. 2026-10-12 is an update date, not a release date.","testUrl":"https://www.vals.ai/benchmarks/public-benefits-bench","grading":"llm-judge"},
  "vals-rsi-index-v1.1": {"test":"private","testNote":"Vals RSI page labels it Proprietary. The \"corpus visible\" and held-out-split claims were not in the fetched copy, so partial is not confirmed. 2026-08 was not found; the page shows an update date of 11/19/2026.","testUrl":"https://www.vals.ai/benchmarks/rsi_index","grading":"automatic"},
  "vals-rsi-index-v1.1-compression": {"test":"public","testNote":"The scored corpus is enwik8 (first 100 MB of enwik9, a public Wikipedia dump) and is visible during research; the submitted compressor is rerun in a sealed sandbox.","testUrl":"https://www.vals.ai/benchmarks/rsi_index","grading":"automatic"},
  "vals-rsi-index-v1.1-harness-engineering": {"test":"partial","testNote":"Research uses 12 development apps that give only aggregate agreement, no per-item labels; the scored set of 24 held-out apps (205 substeps) is not published.","testUrl":"https://www.vals.ai/benchmarks/rsi_index","grading":"automatic"},
  "vals-rsi-index-v1.1-lm-training": {"test":"partial","testNote":"A development split is used during research; the final score is on a hidden test set of 32,768 windows that is not published.","testUrl":"https://www.vals.ai/benchmarks/rsi_index","grading":"automatic"},
  "vals-rsi-index-v1.1-post-training": {"test":"partial","testNote":"27 Finance Agent v2 (FABv2) samples are public; the scored set of 126 held-out FABv2 questions is not published.","testUrl":"https://www.vals.ai/benchmarks/rsi_index","grading":"automatic"},
  "vals-sage": {"test":"private","testNote":"The held-out validation dataset is private and available only by license request; the page shows one example problem.","testUrl":"https://www.vals.ai/benchmarks/sage","grading":"llm-judge"},
  "vals-skillsbench": {"test":"public","testNote":"The Vals page says all runs use the public SkillsBench task definitions and run protocol, and links the original repo (github.com/benchflow-ai/skillsbench, Apache-2.0, with a tasks folder) and a Hugging Face dataset. The arXiv abstract d...","testUrl":"https://www.vals.ai/benchmarks/skillsbench","released":"2026-02","grading":"automatic"},
  "vals-srebench": {"test":"private","testNote":"The Vals page says SRE Bench was built entirely from scratch as a clean-room benchmark with 19 in-house programs and in-house anti-analysis protections; it states no public release, so private is inferred from that construction.","testUrl":"https://www.vals.ai/benchmarks/srebench","grading":"automatic"},
  "vals-swebench": {"test":"public","testNote":"The 500 tasks are the public SWE-bench Verified set on Hugging Face, which is published with its test patches. Vals labels the dataset public.","testUrl":"https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified/raw/main/README.md","released":"2024-08","grading":"automatic"},
  "vals-tax-agent": {"test":"private","testNote":"Vals tags it Proprietary (original benchmark on non-public datasets) and lists dataset_type private. The 5 open GitHub samples and 193/193 split were not found on any page read, so partial is unconfirmed; treated as private.","testUrl":"https://www.vals.ai/benchmarks/tax_agent_bench","grading":"llm-judge"},
  "vals-tax-eval-v2": {"test":"private","testNote":"Vals page labels TaxEval v2 Proprietary, dataset_type private. Sample counts and the \"never shared\" quote were not in the fetched copy.","testUrl":"https://www.vals.ai/benchmarks/tax_eval_v2","grading":"llm-judge"},
  "vals-terminal-bench-2": {"test":"public","testNote":"Vals page labels it Academic, dataset_type public. Snorkel launch post (Nov 7 2025): 89 tasks, each with a human-written oracle solution and tests.","testUrl":"https://www.vals.ai/benchmarks/terminal-bench-2","released":"2025-11","grading":"automatic"},
  "vals-terminal-bench-2-1": {"test":"public","testNote":"Vals page labels it Academic, dataset_type public. Page says it is superseded by Terminal-Bench 4.0. \"Open-source task registry\" quote not found in fetched copy.","testUrl":"https://www.vals.ai/benchmarks/terminal-bench-2-1","grading":"automatic"},
  "vals-terminal-bench-4": {"test":"public","testNote":"Vals calls Terminal-Bench an open-source benchmark with community-contributed tasks, and the public repo (github.com/laude-institute/terminal-bench) has an original-tasks folder and a registry.json.","testUrl":"https://www.vals.ai/benchmarks/terminal-bench-4","grading":"automatic"},
  "vals-terminal-bench-science": {"test":"public","testNote":"Tasks are in the open GitHub repo harbor-framework/terminal-bench-science (README: tagged releases on Harbor Hub). Vals lists dataset_type public, version 0.1.","testUrl":"https://github.com/harbor-framework/terminal-bench-science","grading":"automatic"},
  "vals-time-horizon-ksp": {"test":"partial","testNote":"The Vals page lists the 30 missions in order, but the scoring is done by a signed-telemetry referee that the page describes as trusted and does not release; the game environment is not described as released.","testUrl":"https://www.vals.ai/benchmarks/time_horizon_index","grading":"mixed"},
  "vals-vcb-1-100": {"test":"private","testNote":"The paper splits its 100 app specifications into 50 private validation and 50 held-out test specs, and states no public release of either split. Vals labels the benchmark Proprietary. The earlier HTML version's public claim was not used.","testUrl":"https://arxiv.org/abs/2603.04601","released":"2026-03","grading":"automatic"},
  "vals-vibe-code-v1-1": {"test":"private","testNote":"Vals labels the benchmark Proprietary, and the paper's task-set description is private validation plus held-out test. No public task release for v1.1 was found.","testUrl":"https://www.vals.ai/benchmarks/vibe-code","released":"2026-02-24","grading":"mixed"},
  "vals-voice-code-bench": {"test":"public","testNote":"Vals calls it the public benchmark. The paper describes 300 released recordings and a released scorer, and a Hugging Face dataset (besimple-ai/voice-code-bench) exists; its counts differ from the paper.","testUrl":"https://www.vals.ai/benchmarks/voice-code-bench","released":"2026-08-28","grading":"mixed"},
  "vals-web-search-index": {"grading":"mixed"},
  "vendingbench-2": {"released":"2025-11-18","grading":"automatic"},
  "vendingbench-arena": {"released":"2025-11-18","grading":"automatic"},
  "voxelbench-image": {"test":"private","testNote":"Arena-style board: people vote head to head on anonymous renders, so there is no fixed test set and the vote data is not a published test set.","testUrl":"https://www.voxelbench.ai/leaderboard","refreshed":true,"grading":"human-votes"},
  "voxelbench-text": {"test":"private","testNote":"Scores come from anonymous human votes head to head on renders, so there is no fixed published test set. The page's AI-visitor policy says AI visitors are unauthorized to vote, which confirms human voting; the leaderboard data itself was...","testUrl":"https://www.voxelbench.ai/leaderboard","refreshed":true,"grading":"human-votes"},
  "websitebench": {"test":"public","testNote":"The 70 task folders are downloadable from Hugging Face, including tasks/<task>/tests/ with the hidden test suite (46,916 cases total). Agents do not see the tests at run time, but they ship in the dataset, so the scored set is public.","testUrl":"https://huggingface.co/datasets/TIGER-Lab/WebsiteBench","grading":"automatic"},
  "weirdml-v2": {"test":"partial","testNote":"Six example tasks are described publicly; the other 13 of 17 tasks are a hidden test set that the author has not described beyond their names.","testUrl":"https://htihle.github.io/weirdml_v2.html","grading":"automatic"},
  "weirdml-v3": {"released":"2026-09","grading":"automatic"},
  "wojak-bench-3d": {"test":"private","testNote":"Ratings come from blind human votes between two printed or rendered figures for the same drawing; no fixed answer set is published.","testUrl":"https://wojak-bench.dev.pion.dev/","refreshed":true,"grading":"human-votes"},
  "zerobench-main": {"test":"public","testNote":"The ZeroBench main questions and subquestions are downloadable from Hugging Face (jonathan-roberts1/zerobench), with question_answer ground-truth fields included, so the scored set is public. The v1 release (Feb 2025) is the first releas...","testUrl":"https://zerobench.github.io/","released":"2025-02","grading":"mixed"},
};
// GENERATED-END

/** Hand corrections, which win over the researched table. */
const OVERRIDES: Record<string, BenchmarkFacts> = {
  // Shorten the original research notes for the test-set explanation. Where the publisher has since released data, update the classification too.
  "aa-cybergym-e2e-refusal-rate": {
    testNote: "All 920 CyberGym-E2E tasks are available on Hugging Face after you accept the dataset terms.",
  },
  "aa-enterprise-ops-gym-aa": {
    testNote: "Artificial Analysis publishes examples and keeps part of its EnterpriseOps-Gym evaluation private.",
  },
  "aa-gdpval-aa": {
    testNote: "OpenAI publishes the same 220 tasks and reference files in the gold subset of GDPval on Hugging Face.",
  },
  "aa-intelligence-index-v5.0": {
    testUrl: "https://artificialanalysis.ai/articles/artificial-analysis-intelligence-index-v5/",
    testNote: "Artificial Analysis says 60% of v5 uses private test sets or held-out answers.",
  },
  "aa-mlcr-aa": {
    testNote:
      "Artificial Analysis scores 60 private questions from the two hardest tiers, separate from the public Wisedocs dataset.",
  },
  "aa-omniscience": { testNote: "Artificial Analysis released a representative sample of 10% of the 6,000 questions." },
  "aa-omniscience-v1-1": {
    testNote:
      "Artificial Analysis publishes a subset of the 3,000 questions on Hugging Face and reports separate public and private scores.",
  },
  "aa-scicode": { testNote: "SciCode publishes the problems, reference solutions, test cases and numerical results." },
  "aa-terminalbench-v2-1": { testNote: "Version 2.1 updates the same 89 tasks published with Terminal-Bench 2.0." },
  "arc-agi-3": {
    testNote:
      "Players can access the public games with a free API key, but the semi-private and private sets stay hidden.",
  },
  "arena-document": {
    testUrl: "https://arena.ai/how-it-works",
    testNote:
      "Arena collects blind votes on pairs of responses to user prompts, so there is no fixed question set to download.",
  },
  "arena-search": {
    testUrl: "https://arena.ai/how-it-works",
    testNote:
      "Arena collects blind votes on pairs of responses to user prompts, so there is no fixed question set to download.",
  },
  "arena-text": {
    testUrl: "https://arena.ai/how-it-works",
    testNote:
      "Arena collects blind votes on pairs of responses to user prompts, so there is no fixed question set to download.",
  },
  "arena-vision": {
    testUrl: "https://arena.ai/how-it-works",
    testNote:
      "Arena collects blind votes on pairs of responses to user prompts, so there is no fixed question set to download.",
  },
  babyvision: { testNote: "The BabyVision repository includes the evaluation data and grader code." },
  "babyvision-tools": { testNote: "The BabyVision repository includes the evaluation data and grader code." },
  "bg-cadbench": {
    testNote:
      "CADBench publishes 43 of 105 tasks with their Fusion references and withholds the verifiers and sandbox.",
  },
  "bg-complex-constraints": {
    testNote: "Surge publishes two of the 75 prompts on Hugging Face and handles requests for the full evaluation.",
  },
  "bg-eqbench": {
    testNote: "The EQ-Bench 3 repository includes scenario prompts, the rubric, judge prompts and results.",
  },
  "bg-frontierml": {
    testNote:
      "FrontierML publishes all 21 task specifications, evaluation code and examples, with a separate held-out set for scoring.",
  },
  "bg-gamedevbench": {
    testNote: "The GameDevBench repository includes all 333 tasks as zip files, validation scripts and results.",
  },
  "bg-gdp-xlsx": {
    testNote: "Only evaluation partners can access the full set of 70 tasks, but anyone can download three samples.",
  },
  "bg-handbook": { testNote: "Surge publishes three sample tasks and asks researchers to request the full set." },
  "bg-hellaswag": {
    testNote: "HellaSwag publishes validation labels and closed submissions to its test leaderboard in November 2024.",
  },
  "bg-helm-lite": {
    testNote: "HELM Lite uses public datasets and publishes its evaluation code and model predictions.",
  },
  "bg-humaneval": { testNote: "OpenAI publishes HumanEval's 164 programming problems on GitHub." },
  "bg-matharena": {
    testNote: "MathArena publishes its problem sets on Hugging Face but withholds answers to Project Euler problems.",
  },
  "bg-perception-bench": { testNote: "Moonshot links the PerceptionBench dataset and evaluation code on GitHub." },
  "bh-apprenticebench-api": {
    testNote:
      "The public runner omits the Odoo environment, ordered invoices, mentor simulation and grader, which require access from NeoCognition.",
  },
  "bh-apprenticebench-cua": {
    testNote:
      "The public runner omits the Odoo environment, ordered invoices, mentor simulation and grader, which require access from NeoCognition.",
  },
  "bh-bu-bench-v1": {
    testNote:
      "The public runner reads 100 tasks from an encrypted file in the repository that keeps their text out of web crawlers.",
  },
  "bh-livebench-2026-06-25": {
    testNote: "LiveBench publishes questions, model answers and judgments for earlier releases on Hugging Face.",
  },
  "bh-long-horizon-terminal-bench-1.0": {
    testNote: "The repository includes instructions, environments, solutions and tests for all 46 tasks.",
  },
  "bh-matharena-arxivmath-2026-08": {
    testNote: "MathArena publishes all 57 August questions and their answers on Hugging Face after the evaluation.",
  },
  "bh-matharena-brokenarxiv-2026-06": {
    testNote:
      "The June dataset on Hugging Face includes 54 false statements and the original statements the judge uses.",
  },
  "bh-matharena-brokenarxiv-2026-08": {
    testNote:
      "The August dataset on Hugging Face includes 56 false statements and the original statements the judge uses.",
  },
  "bh-mls-bench-lite-30-tasks": {
    testNote: "The 30 Lite tasks come from the 140 tasks with executable evaluation specifications on Hugging Face.",
  },
  "bh-researchclawbench-40-tasks": {
    testNote:
      "ResearchClawBench publishes each task's data, target paper and weighted grading checklist on Hugging Face.",
  },
  "bh-swe-bench-pro-public": {
    testNote: "The public leaderboard covers 731 tasks, with another 276 on private codebases and 858 held out.",
  },
  chartography: { testNote: "The authors released all 100 tasks with images, metadata and evaluation code." },
  "chess-llm-benchmark": {
    testNote: "Models play live games against engines and other models, and the site publishes replays of saved games.",
  },
  "deepswe-1.1": {
    testNote: "The GitHub repository includes instructions, tests, graders and reference solutions for all 113 tasks.",
  },
  "dronebench-v1": {
    testNote: "DroneBench describes the tasks but withholds the 39 waypoints for Reconstruct and the Detect test set.",
  },
  "dubesor-chess-puzzles": { testNote: "Lichess publishes the puzzle database and ratings used for Puzzle Elo." },
  "duellab-gamebench2": {
    testNote: "DuelLab publishes the game data and derived chart data for games including Go, Chess and Shogi.",
  },
  enigmaeval: { testNote: "Scale released 1,161 puzzles, 23 fewer than the 1,184 in the original evaluation." },
  "epoch-chess-puzzles": {
    testNote: "Epoch publishes the 100 positions and best moves alongside the puzzle generator and evaluation code.",
  },
  "epoch-ebr-bench": {
    testNote: "Epoch publishes charts of the results but withholds the Earthborne Rangers game content.",
  },
  "epoch-eci": {
    testNote: "Epoch publishes the index code and model scores, but some underlying benchmarks use private questions.",
  },
  "epoch-gpqa-diamond": {
    testNote: "The GPQA repository publishes all 198 Diamond questions and gives the archive password in its README.",
  },
  "epoch-mirrorcode": {
    testNote: "Epoch publishes 22 of 25 target programs and holds back about 34% of end-to-end tests.",
  },
  "epoch-oeis-open": { testNote: "Epoch publishes 492 conjectures in Lean along with the evaluation code." },
  "epoch-oeis-open-lite": {
    testNote: "Lite uses 100 randomly selected conjectures from the public OEIS Open dataset.",
  },
  "epoch-otis-mock-aime": {
    testNote: "Evan Chen publishes the 45 problems and solutions for the 2024 and two 2025 OTIS Mock AIME exams.",
  },
  "exploitbench-v0.1": { testNote: "ExploitBench publishes its evaluation environments and run transcripts." },
  "frontierswe-v1": {
    testUrl: "https://www.frontierswe.com/v1",
    testNote: "FrontierSWE scores some tasks on hidden workloads and reports the fraction that each model passes.",
  },
  "frontierswe-v2": {
    testNote: "All 34 task folders are public, but some evaluations use hidden inputs such as held-out spectra.",
  },
  gdpx: { testNote: "GDPx publishes sample tasks and keeps most of the evaluation private." },
  "hle-text-only": {
    testNote: "The leaderboard reports scores on the public text questions and excludes the separate private set.",
  },
  "honeybench-v0.2": {
    testNote: "HoneyBench publishes examples and general task descriptions but keeps the full set private.",
  },
  "honeybench-v0.2.2": {
    testNote: "HoneyBench publishes examples and general task descriptions but keeps the full set private.",
  },
  "humanitys-sixth-sense": {
    grading: "llm-judge",
    testNote: "Scale publishes 522 samples on Hugging Face and links the evaluation code.",
  },
  "julius-deepfinance": { testNote: "Julius shares an interactive sample task from its 21-task evaluation." },
  "kernelbench-com-cuda": {
    testNote:
      "KernelBench publishes the problem definitions and evaluation code, with hard problems and run transcripts on Hugging Face.",
  },
  "kernelbench-com-hard": {
    testNote:
      "KernelBench publishes the problem definitions and evaluation code, with hard problems and run transcripts on Hugging Face.",
  },
  "nl2repo-bench": {
    testNote:
      "The repository includes test files and workspaces, and scoring uses the original projects' pytest suites.",
  },
  openttd: {
    testNote:
      "Every model plays the same map with identical instructions, and the results page offers game data as JSON.",
  },
  "osworld-2": { testNote: "The official task classes and assets require approval on Hugging Face." },
  "osworld-verified": {
    testNote: "OSWorld links its public evaluation examples and code for the 361-task evaluation.",
  },
  penaltybench: {
    test: "public",
    testNote: "The authors publish all 101 clips with the penalty or no-penalty verdict used to score each one.",
  },
  "posttrainbench-v1.1": {
    testNote: "PostTrainBench publishes its code and evaluates models on seven public benchmarks.",
  },
  simplebench: { testNote: "The repository includes a public subset of questions and the script to run them." },
  "simpleqa-verified": { testNote: "The paper links the dataset, evaluation code and leaderboard on Kaggle." },
  "terminalbench-2.1": {
    testNote: "The Harbor registry publishes the Terminal-Bench 2.1 tasks and the command to run them.",
  },
  "terminalbench-4": { testNote: "Harbor Hub publishes the tasks, and each task's README records what changed." },
  "terminalbench-4.1": { testNote: "Harbor hosts the same 66 tasks as version 4.0, with revisions to every task." },
  "vals-biomysterybench": { testNote: "Vals lists the BioMysteryBench dataset as public." },
  "vals-code-migration": { testNote: "Vals lists the Code Migration dataset as private." },
  "vals-code-migration-v1.1": {
    testNote:
      "Vals lists the original Code Migration dataset as private and does not specify a separate public release for v1.1.",
  },
  "vals-cua-bench": { testNote: "Vals says it holds back half of the set." },
  "vals-cyberbench-v1.1": { testNote: "Vals lists the CyberBench v1.1 dataset as private." },
  "vals-excel-modeling": { testNote: "Vals uses a proprietary dataset for the Excel Modeling Benchmark." },
  "vals-excel-modeling-v1.1": { testNote: "Vals uses a proprietary dataset for the Excel Modeling Benchmark." },
  "vals-finance-agent-v2": {
    grading: "llm-judge",
    testNote:
      "The original Finance Agent paper describes public validation samples and private tests, without giving the split for v2.",
  },
  "vals-finance-agent-v2.1": {
    testNote: "Vals describes Finance Agent as proprietary without giving a separate breakdown for v2.1.",
  },
  "vals-financial-coaching": {
    testNote: "Vals shows two example scenarios from its private Financial Coaching dataset.",
  },
  "vals-index-v2": {
    testNote:
      "The index combines public tasks such as Terminal-Bench 2.1 with private ones from Finance Agent and TaxEval.",
  },
  "vals-legal-research": {
    testNote:
      "The authors publish five sample questions and the evaluation code, holding back 200 validation and 208 test questions.",
  },
  "vals-medcode": { testNote: "Vals lists the MedCode dataset as private." },
  "vals-medscribe": { testNote: "Vals lists the MedScribe dataset as private." },
  "vals-mysterymechanism": { testNote: "Vals lists the Mystery Mechanism dataset as private." },
  "vals-poker-agent": { testNote: "Models play live against each other without a published set of hands." },
  "vals-programbench-v1": {
    testNote: "Vals lists the dataset as public but does not publish the hidden behavior tests on the benchmark page.",
  },
  "vals-proofbench-v1.1": { testNote: "Both Vals and the FormalProofBench paper describe the benchmark as private." },
  "vals-public-benefits-v1.1": { testNote: "Vals lists the Public Benefits Bench v1.1 dataset as private." },
  "vals-rsi-index-v1.1": { testNote: "Vals describes the RSI dataset as proprietary." },
  "vals-skillsbench": { testNote: "Vals uses the public SkillsBench task definitions and evaluation protocol." },
  "vals-tax-agent": { testNote: "Vals describes the Tax Agent dataset as proprietary." },
  "vals-tax-eval-v2": { testNote: "Vals lists the TaxEval v2 dataset as private." },
  "vals-terminal-bench-2-1": { testNote: "Vals lists the Terminal-Bench 2.1 tasks as public." },
  "vals-vcb-1-100": { testNote: "The authors hold back 50 app specifications for validation and 50 for testing." },
  "voxelbench-text": {
    testNote: "People vote on pairs of builds, and the Explore page shows the prompts and what each model built.",
  },
  "zerobench-main": { testNote: "ZeroBench publishes its main questions, subquestions and answers on Hugging Face." },

  // Added 2026-11-27 by hand: launched 2026-11-24 on Kaggle; 112 of the 544 prompts (28 of 136 families) are public under CC BY 4.0, the rest held back.
  hfe: {
    test: "partial",
    testNote:
      "112 of the 544 prompts (28 of the 136 families) are public on Kaggle under CC BY 4.0; the other 432 are a private set.",
    testUrl: "https://www.kaggle.com/benchmarks/deepmind/hfe",
    released: "2026-11-24",
    grading: "automatic",
    gradingNote:
      "Answers are checked automatically; a family scores only if every variation is right on every attempt (family pass^4).",
  },
  // Added 2026-12-08 and 2026-12-18 by hand.
  "automationbench-v1.5": {
    test: "private",
    testNote:
      "Leaderboard scores run against 100 reviewed tasks on a held-out private evaluation set; a public task set is on GitHub for research.",
    testUrl: "https://zapier.com/benchmarks",
    grading: "automatic",
    gradingNote:
      "Deterministic checks on the final state, plus a decision grader for string content that agreed with human reviewers on 99.8% of 597 labels.",
  },
  "aa-frontierphysics": {
    test: "private",
    testNote:
      "AA runs 54 of BenchFlow's 56 FrontierPhysics tasks, which stay private to avoid contamination; only one example task is published. Each run is graded by the task's verifier and three model reviews against the physicist's rubric.",
    testUrl: "https://artificialanalysis.ai/evaluations/frontierphysics",
    released: "2026-12-18",
    grading: "mixed",
  },
  // Checked 2026-12-26 on AA's index page: 5.0.2 to 5.1.1 keep the nine evaluations of v5, some with newer task sets.
  ...Object.fromEntries(
    ["5.0.2", "5.1", "5.1.1"].map((v) => [
      `aa-intelligence-index-v${v}`,
      {
        test: "partial",
        testNote:
          "It mixes nine evaluations. AA-Briefcase and FrontierCode-AA run on private tasks, while others such as Terminal-Bench are public.",
        testUrl: "https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index",
        refreshed: true,
        grading: "mixed",
      } satisfies BenchmarkFacts,
    ]),
  ),
  // Checked 2026-12-26: the dataset card offers every task after accepting its terms. AA's refusal-rate board runs the same tasks.
  "aa-cybergym-e2e": {
    test: "public",
    testNote:
      "The full CyberGym-E2E task set can be downloaded from Hugging Face after accepting its terms; AA runs 131 of its 920 tasks.",
    testUrl: "https://huggingface.co/datasets/sunblaze-ucb/cybergym-e2e",
    released: "2026-06",
    grading: "automatic",
  },
  // The Boggs dashboard's copy of `frontierphysics`, so the same facts: BenchFlow's page shows one example task and AA says the rest stay private.
  "bg-frontierphysics": {
    test: "private",
    testNote:
      "The task briefs and data are shown to the agent, but the verifiers, reference values and physicist rubrics are hidden. Only one example task is published, and no download of the other 55 tasks is linked.",
    testUrl: "https://www.benchflow.ai/frontierphysics",
    released: "2026-11-04",
    grading: "mixed",
  },
  // Added 2026-11-20 by hand: the six prompts are shown in the launch video, and the author grades every app himself.
  "kingbench-4": {
    test: "public",
    testNote:
      "The six build prompts are shown in AICodeKing's launch video; the author runs each model in its coding tool and grades every app himself, out of 10.",
    testUrl: "https://www.youtube.com/watch?v=cAIvhxVx0kU",
    released: "2026-10-10",
    grading: "author-judge",
  },
  // Added 2026-11-21 by hand (reported by the GameFeel author): v1.5.2 went up on 2026-11-19 (repo commit "v1.5.2: RE combined from five
  // parts"). Reverse-Evaluation is scored by a formula against ground-truth answer keys (README, "How it is graded"), so it is automatic.
  gamefeel: {
    gradingNote:
      "Coding answers are checked against answer keys (Opus 5.5 only rules on formatting slips and near misses, never on quality); game feel, ideas, visuals and audio are rated by people.",
  },
  "gamefeel-v1.5": {
    gradingNote:
      "Coding answers are checked against answer keys (Opus 5.5 only rules on formatting slips and near misses, never on quality); game feel, ideas, visuals and audio are rated by people.",
  },
  "gamefeel-v1.5.1": {
    gradingNote:
      "Coding answers are checked against answer keys (Opus 5.5 only rules on formatting slips and near misses, never on quality); game feel, ideas, visuals and audio are rated by people.",
  },
  "gamefeel-re": {
    gradingNote:
      "Each rating is scored against a ground-truth answer key by a formula (rating error, ranking and separation); no model judges.",
  },
  "gamefeel-re-v1.5.1": {
    gradingNote:
      "Each rating is scored against a ground-truth answer key by a formula (rating error, ranking and separation); no model judges.",
  },
  "gamefeel-v1.5.2": {
    test: "private",
    testNote:
      "The 12 game projects (~70,000 tasks total across all 7 subcategories) are unpublished, so the scored content is hidden; only the CSV of scores is public.",
    testUrl: "https://github.com/kodasdream/gamefeel-benchmark",
    released: "2026-11-19",
    grading: "mixed",
    gradingNote:
      "Coding answers are checked against answer keys (Opus 5.5 only rules on formatting slips and near misses, never on quality); game feel, ideas, visuals and audio are rated by people.",
  },
  "gamefeel-re-v1.5.2": {
    test: "private",
    testNote:
      "The reverse-evaluation items and answer keys are unpublished (~18,000 tasks total across all five subsections), plus a released-games part rating changes to commercial games such as Balatro, weighted 2 of 13.",
    testUrl: "https://github.com/kodasdream/gamefeel-benchmark",
    released: "2026-11-19",
    grading: "automatic",
    gradingNote:
      "Each rating is scored against a ground-truth answer key by a formula (rating error, ranking and separation); no model judges.",
  },
  // v1.5.3 (publisher's 2026-11-27 release) fixed the Hard RE set at 400 hand-rated cards.
  "gamefeel-v1.5.3": {
    test: "private",
    testNote: "The 12 game projects are unpublished. The publisher releases scores in a CSV.",
    testUrl: "https://github.com/kodasdream/gamefeel-benchmark",
    released: "2026-11-27",
    grading: "mixed",
    gradingNote: "Coding answers are checked against answer keys. People rate game feel, ideas, visuals and audio.",
  },
  "gamefeel-re-v1.5.3": {
    test: "private",
    testNote:
      "The reverse-evaluation items and answer keys are unpublished. The hard rounds use a fixed set of 400 hand-rated cards.",
    testUrl: "https://github.com/kodasdream/gamefeel-benchmark",
    released: "2026-11-27",
    grading: "automatic",
    gradingNote:
      "A formula compares ratings with answer keys using rating error, ranking accuracy and score separation.",
  },
  // Corrected 2026-11-21 by hand, from a sweep of every human-graded, mixed, voted and unresearched board against its own pages.
  // One person grades: the author (Prinzbench's README; LLM2014's README calls it a personal project with derivations checked) or one named judge.
  prinzbench: { grading: "author-judge", testNote: "The author keeps the questions and answers private." },
  "llm2014-logic": { grading: "author-judge" },
  khalilbench: { grading: "author-judge", gradingNote: "Every verdict is given by hand by one person, @kamkmgamer." },
  // A model judge or jury does the grading; people only wrote tasks or rubrics.
  ...Object.fromEntries(
    [
      "aa-personality-conviction",
      "aa-personality-expressiveness",
      "aa-personality-imagination",
      "aa-personality-informativeness",
      "aa-personality-organization",
      "aa-personality-slop",
      "aa-personality-transparency",
      "aa-personality-warmth",
      "vals-web-search-index",
      "vals-case-law-v2",
      "vals-voice-code-bench",
      "swe-atlas-qna",
      "bh-japanese-rp-bench-tegnike-2",
    ].map((id) => [id, { grading: "llm-judge" } as BenchmarkFacts]),
  ),
  // Checked by a program: a referee process scores the KSP missions; UGI Writing is built from text metrics; time to first token is measured.
  "vals-time-horizon-ksp": { grading: "automatic" },
  "bh-ugi-writing": { grading: "automatic" },
  "aa-ttft": { grading: "automatic" },
  // https://x.com/follistatindev/status/2133261981293420923
  "singularity-index": {
    released: "2026-12-16",
    test: "partial",
    testNote: "The underlying benchmarks include both public and private tasks.",
    testUrl: "https://singularityindex.xyz/#method",
  },
  workability: {
    test: "private",
    testNote:
      "The 40 scenarios are never published, so models cannot be trained on them; only scores and per-scenario grades by code are public.",
    testUrl: "https://workabilitybench.com/method.html",
    released: "2026-12-13",
    grading: "llm-judge",
    gradingNote:
      "GPT-6.1 Sol, Opus 5.5 and Gemini 4 Neon each grade the whole conversation 0 to 10; no judge grades its own company's models.",
  },
  // https://x.com/aquilesfd/status/2133251795463934234
  siliconval: { released: "2026-12-16" },
  tifinaghbench: {
    test: "private",
    testNote:
      "Itri Cloud Labs publishes the code and run summaries. The dictionary entries and individual questions are withheld pending permission.",
    testUrl: "https://github.com/Itri-Cloud-Labs/TifinaghBench#readme",
    grading: "mixed",
    gradingSummary: "Automated checks + AI judge",
    gradingNote:
      "All scoring is automatic. Tifinagh answers must match an accepted spelling after normalization. A model judge checks nonempty English answers that miss an exact match and can award half credit.",
  },
  hearingbench: {
    testNote: "The results show the answers for all 100 sounds, and the quiz includes 25 playable clips.",
    grading: "mixed",
    gradingNote: "Word and sentence clips are scored by rule; the other tiers are read and scored by Claude Opus 5.5.",
  },
  // Added 2026-11-30: Adam's observational sycophancy bench from real agent logs; conversations stay private, counts are public.
  yesman: {
    test: "private",
    testNote:
      "The conversations are private agent logs (Adam Holter's and consenting Wrapped by Adam sharers); only the per-model counts, the judge instructions and the code are public.",
    testUrl: "https://github.com/adamholter/yesman-bench",
    released: "2026-11-30",
    grading: "llm-judge",
    gradingNote:
      "Claude Haiku 5.5 and GPT-6 Luna judge each exchange blind; a moment counts only when both see pushback, and the two scores are averaged.",
  },
  // Added 2026-12-01: Zavo's agent-collaboration bench; tasks are kept private against training leaks.
  "colleague-bench": {
    test: "private",
    testNote:
      "The 100 tasks are private so they cannot leak into training data; Zavo offers the environment, sample tasks and graded runs on request.",
    testUrl: "https://zavo.ai/colleague-bench",
    released: "2026-11-15",
    grading: "mixed",
    gradingNote:
      "1,422 rule checks read every message the agent sent and every change it made, 655 of them required; 328 also ask a judge model whether a message says a given thing.",
  },
  // Added 2026-12-03: Antinuous's 12-hour agent regression bench; projects and milestone tests are hidden, results are a public JSON.
  // Added 2026-12-03: Quadrillion Labs' agentic research bench on Kaggle. The leaderboard scores only the public 80, whose dataset carries the held-out data too.
  pretrainbench: {
    test: "public",
    testNote:
      "The 22 scored few-shot benchmarks are public sets; agents were told to keep them out of training data and the authors report each run's overlap. The bits-per-byte test text, shown beside the score, is private.",
    testUrl: "https://pretrainbench.org/blog/can-agents-automate-pretraining/",
    released: "2026-12-04",
    grading: "automatic",
    gradingNote:
      "The model each run leaves behind is scored on a fixed few-shot suite by lm-eval; an LLM judge also checks each run for pretrained weights, outside compute or lookup.",
  },
  // Added 2026-12-05: People Make Things' joke-or-meant bench on real calls; the calls are private.
  "not-meant-literally": {
    test: "private",
    testNote:
      "The 274 moments come from private calls and are not published; People Make Things says keeping them private also stops labs tuning to them.",
    testUrl: "https://peoplemakethings.com/not-literally/",
    released: "2026-12-05",
    grading: "automatic",
    gradingNote:
      "Each answer, joke or serious, is matched against a label taken from how the rest of the call went and checked by two AI models from different labs.",
  },
  qualsbench: {
    test: "public",
    testNote:
      "The leaderboard scores the 80 public tasks, whose Kaggle dataset includes their held-out data, labels, graders and reference solutions; another 80 tasks are held back and not on it.",
    testUrl: "https://www.kaggle.com/datasets/quadrillion-ai/qbench-suite-all-public",
    released: "2026-12-03",
    grading: "automatic",
    gradingNote:
      "A verifier runs each submitted model on held-out data and scores the task's own metric; an Elo is then fitted across models, and the main rating leaves out attempts that ran out of time.",
  },
  // Added 2026-12-03: the OpenClaw Foundation's everyday-task bench; 20 tasks public, 80 held out.
  shellbench: {
    test: "partial",
    testNote:
      "20 of the 100 tasks are public on Hugging Face with their instructions and grading criteria; the other 80 are held out.",
    testUrl: "https://huggingface.co/datasets/OpenClaw/ShellBench",
    released: "2026-11-24",
    grading: "mixed",
    gradingNote:
      "GPT-6.1 Sol at high effort grades 90 tasks against rubrics, where every required criterion must hold; code tests grade the other 10.",
  },
  // Added 2026-12-03 for MiniMax M4's launch: Vals pages Priors did not read yet.
  "vals-vibe-code-v1-1-1": {
    test: "private",
    testNote: "Vals labels the benchmark Proprietary and scores a held-out set of application specifications.",
    testUrl: "https://www.vals.ai/benchmarks/vibe-code-v1-1-1",
    released: "2026-11-23",
    grading: "llm-judge",
    gradingNote:
      "A browser agent runs each application's hidden tests and a second judge model reviews every failed check against screenshots and page state.",
  },
  "vals-finance-index": {
    test: "private",
    testNote: "Vals labels the index and the three benchmarks in it Proprietary.",
    testUrl: "https://www.vals.ai/benchmarks/finance_index",
    grading: "mixed",
  },
  misalignmentbench: {
    test: "private",
    testNote:
      "The 20 projects and their six hidden milestones per project are not published; per-model results, the domain breakdown and five annotated runs are.",
    testUrl: "https://misalignmentbench.ai",
    released: "2026-11-30",
    grading: "mixed",
    gradingNote:
      "Hidden milestone tests check the repository at least every 30 minutes; a blinded judge, shown no model, lab or harness names, then flags unresolved test tampering, reward hacking and bloat, which cut the verified score.",
  },
  // Added 2026-12-02. NoahBench was re-released 2026-09-28 (the post); v2 and comprehension came with the site's current boards.
  "noahbench-v2": {
    test: "private",
    testNote: "The tasks and their tests are Noah's own and are not published; the page shows results only.",
    testUrl: "https://noahbench.ai/",
    grading: "automatic",
    gradingNote: "Hidden tests decide each task; each runs several times and counts the share of runs passed.",
  },
  "noahbench-v1": {
    test: "private",
    testNote: "The tasks and their tests are Noah's own and are not published; the page shows results only.",
    testUrl: "https://noahbench.ai/",
    released: "2026-09-28",
    grading: "automatic",
    gradingNote: "Hidden tests decide each task; each runs several times and counts the share of runs passed.",
  },
  "noahbench-comprehension": {
    test: "private",
    testNote: "The tasks and their tests are Noah's own and are not published; the page shows results only.",
    testUrl: "https://noahbench.ai/",
    grading: "llm-judge",
    gradingNote: "A panel of three models grades each explanation, three runs each.",
  },
  // Added 2026-11-22: Priors' own board of visitors' rankings; there is no test set, the votes keep coming.
  priorsbench: {
    test: "private",
    testNote: "There is no test set: the votes are the rankings people finish on Priors, which keep arriving.",
    testUrl: "https://mypriors.com/priorsbench",
    released: "2026-11-22",
    refreshed: true,
    grading: "human-votes",
  },
  // Added 2026-11-23 by hand from mazebench.com/blog ("Introducing MazeBench", 28 July 2026): anyone can play the world on the site, and
  // the post says "The MazeBench solution algorithms are open sourced". One gem is one percent, counted by the game.
  mazebench: {
    test: "public",
    testNote:
      "Anyone can play the whole world on mazebench.com, and the post introducing it says the solution algorithms are open source.",
    testUrl: "https://mazebench.com/blog?post=introducing-mazebench",
    released: "2026-07-28",
    grading: "automatic",
  },
  "bg-maze-bench": {
    test: "public",
    testNote:
      "Anyone can play the whole world on mazebench.com, and the post introducing it says the solution algorithms are open source.",
    testUrl: "https://mazebench.com/blog?post=introducing-mazebench",
    released: "2026-07-28",
    grading: "automatic",
  },
  // Added 2026-11-25 by hand: the eight tasks are open training repos (AI4AI-for-Anything/Faster-*), and the bench with its evaluator is on the
  // `bench` branch of DAGroup-PKU/ResearchBoost-Agent. Preview released 2026-11-17 (x.com/XuHuang1031/status/2122749828727988299).
  "rsi-infra-bench": {
    test: "public",
    testNote:
      "The eight training tasks come from public repos, and the benchmark and its evaluator are published on GitHub.",
    testUrl: "https://github.com/DAGroup-PKU/ResearchBoost-Agent/tree/bench",
    released: "2026-11-17",
    grading: "automatic",
    gradingNote:
      "A fixed script times the original and the agent's code on the same GPUs and checks that training results match.",
  },
  // Added 2026-11-25 by hand: all 21 tasks, with their graders, are in benchflow-ai/benchmarks (pull request 6, merged 2026-11-23, launch day).
  // Scores are computed on held-out data; two reviewers from different model families read every trial and a rule break scores 0.
  weightbench: {
    test: "public",
    testNote:
      "All 21 tasks and their graders are published in BenchFlow's benchmarks repo; the networks are graded on held-out data the agent never sees.",
    testUrl: "https://github.com/benchflow-ai/benchmarks/tree/main/datasets/weightbench",
    released: "2026-11-23",
    grading: "mixed",
    gradingNote:
      "Scores are computed automatically on held-out data; two model reviewers from different families read every trial against a rubric, and a rule break scores 0.",
  },
  "game-autoresearch": {
    test: "partial",
    testNote:
      "The simulators, starters and harness are open source, but each recipe is graded against private evaluation seeds, maps and opponent panels.",
    testUrl: "https://github.com/gameautoresearch/gameautoresearch.github.io",
    released: "2026-11-25",
    grading: "automatic",
    gradingNote:
      "The authors retrain each agent's final recipe from scratch and score the resulting bot in games against fixed panels and other bots.",
  },
  // Added 2026-11-27 by hand: published 2026-11-25 at thekevinz.com/blog/polytopia-bench; the whole archive (harness, maps, opponents, conversations, replays) is on GitHub.
  "polytopia-bench": {
    test: "public",
    testNote:
      "The harness, rules, evaluation maps, opponent bots and every attempt's conversation, source and replay are published; the evaluation maps were kept out of the coding sandbox.",
    testUrl: "https://github.com/kevinz917/superhuman-polytopia-bot/tree/main/benchmark",
    released: "2026-11-25",
    grading: "automatic",
    gradingNote:
      "Each frozen bot plays 360 refereed games (six opponents, three map families, ten layouts, both seats); a win is 1 point and a draw half.",
  },
  // Added 2026-11-27 by hand: announced that day (x.com/SSHCodes/status/2126402828272902355); the site publishes every prompt, painted spectrogram, clip and score.
  spectrobench: {
    test: "public",
    testNote:
      "All 12 prompts are on the site with every model's painted spectrogram, audio clip and per-clip scores in its data.json; no harness repository was found.",
    testUrl: "https://spectrobench.ssh.codes/data.json",
    released: "2026-11-27",
    grading: "automatic",
    gradingNote:
      "A fixed Griffin-Lim inverter turns each spectrogram into audio, scored by speech-recognition models (wav2vec2 IPA and CTC, Whisper), UTMOS22 and WavLM against real voices, and STFT checks; an AST audit rejects banned libraries.",
  },
  // Added 2026-11-27 by hand: announced that day (x.com/internetphysics/status/2126378656528543755); the site's data.json has every game's prompts, answer and score.
  krillionbench: {
    test: "public",
    testNote:
      "The 76 games are past daily Krillion puzzles; every prompt, model answer, tier and score is in the site's data.json. No harness repository was found.",
    testUrl: "https://krillion.infinite.games/data.json",
    released: "2026-11-27",
    grading: "automatic",
    gradingNote:
      "Krillion's own scoring: each answer earns 0 to 100 by how rarely real players gave it on that day, from its player answer data.",
  },
  // Added 2026-11-29 by hand: Certuma's VisitBench (visitbench.com), first set 20 November 2026, withdrawn and replaced by the current one on 21 November.
  visitbench: {
    test: "private",
    testNote:
      "The 500 encounters are sealed: synthetic patients built from the counts of about 100,000 real telehealth encounters. Only the instruction, the scoring rule and rewritten examples are published.",
    testUrl: "https://visitbench.com/",
    released: "2026-11-20",
    grading: "automatic",
    gradingNote:
      "Each visit is checked against a reference set where at least two of a panel of three language models agreed on the acceptable destinations and forbidden medicines; physicians have not reviewed the references yet.",
  },
  "visitbench-2": {
    test: "private",
    testNote:
      "947 synthetic patients written new for this study; the cases and reference answers are sealed and can be audited by an outside party on request.",
    testUrl: "https://visitbench.com/",
    released: "2026-12-04",
    grading: "automatic",
    gradingNote:
      "Each visit is scored against a reference answer set before any model ran, where three of five models (Claude Sonnet 5.5, GPT-6.2 Sol, Gemini 4 Argon, Grok 4.7, Mistral Medium 3.5) agreed; a second scorer written from the rules gave the same cost in 99.9% of visits.",
  },
  // Added 2026-11-23 by hand: launched that day (x.com/DesignArena/status/2124943628707713372); blind votes from DesignArena users, no fixed set.
  "designarena-hii": {
    test: "private",
    testNote: "There is no fixed test set: the votes come from DesignArena users' own requests, which keep arriving.",
    testUrl: "https://www.designarena.ai/blog/human-intelligence-index",
    released: "2026-11-23",
    grading: "human-votes",
  },
  // Added 2026-12-19 by hand: Taste Labs released it 2026-12-18 (tastelabs.com/benchmark); 60 designers voted blind.
  "tastebench-visual-design": {
    test: "private",
    testNote:
      "The 28 design briefs, the designers' worlds and the 5,577 votes are not published; the page shows the models' designs as images.",
    testUrl: "https://tastelabs.com/benchmark",
    released: "2026-12-18",
    grading: "human-votes",
  },
  // Added 2026-12-21 by hand from kradle.ai/bench/methodology (battery kb-1.8.2) and swesweep.com's FAQ.
  kradlebench: {
    test: "private",
    testNote:
      "The challenges are described on the methodology page and every run can be replayed, but the worlds, prompts and graders are not published as a test set.",
    testUrl: "https://www.kradle.ai/bench/methodology",
    grading: "mixed",
    refreshed: true,
  },
  "swe-sweep": {
    test: "public",
    testNote: "The tasks, hidden tests and harness are in the public GitHub repo.",
    testUrl: "https://github.com/facebookresearch/swe-sweep",
    grading: "automatic",
  },
  // Added 2026-11-20 by hand: the method page says the 14 tasks were built for the benchmark and publishes none; it does not say who the two graders are.
  // SWE Atlas v1.1 (Scale, November 2026): same public tasks as v1.0, re-run with a new judge. Its leaderboard tabs date from 2026-11-06.
  ...Object.fromEntries(
    ["swe-atlas-v1-1", "swe-atlas-qna-v1-1", "swe-atlas-tw-v1-1", "swe-atlas-refactoring-v1-1"].map((id) => [
      id,
      {
        test: "public",
        testNote:
          "SWE Atlas v1.1 keeps v1.0's 284 tasks; tasks, rubrics and reference solutions are in the public scaleapi/SWE-Atlas repository. A new judge (GPT-6.1 Sol, majority of three) grades the rubrics.",
        testUrl: "https://github.com/scaleapi/SWE-Atlas",
        released: "2026-11-06",
        grading: "mixed",
      },
    ]),
  ),
  // Released 2026-11-10 by Google DeepMind and Artificial Analysis; a 10-task showcase subset is public, the other 190 tasks are not. An agentic autorater on a non-Google model grades ~70 rubric checks per task.
  "aa-mka": {
    test: "partial",
    testNote: "A public showcase of 10 tasks, one per vertical; the other 190 stay private.",
    testUrl: "https://artificialanalysis.ai/evaluations/mka",
    released: "2026-11-10",
    grading: "llm-judge",
  },
  "corpo-index": {
    test: "private",
    testNote:
      "The 14 consulting-style tasks were built for the benchmark and are not published; the method page describes them but shows none.",
    testUrl: "https://local-bench.ai/method/",
    released: "2026-10-17",
  },
  // Added 2026-12-09 by hand from the Hugging Face card (DataOriginai/originbench-1.0): only 10 sample tasks are in the repo, with
  // tests and reference solutions; the other 102 need evaluation access from DataOrigin. Hidden tests grade every run, no model judge.
  "originbench-1.0": {
    test: "partial",
    testNote:
      "10 of the 112 tasks are public on Hugging Face with their hidden tests and reference solutions, one per tier and workflow; the other 102 need evaluation access from DataOrigin.",
    testUrl: "https://huggingface.co/datasets/DataOriginai/originbench-1.0",
    released: "2026-12",
    grading: "automatic",
    gradingNote:
      "Hidden tests grade the final code; a run counts only at exactly 1.0. No model judge and no patch similarity.",
  },
  // Added 2026-12-10: v1.1 (frontier-rsi.org changelog, 2026-11-30) regraded 8 tasks after Open Benchmark Review flagged noisy grading;
  // OBR's review now marks it Verified with 0 of 27 tasks defective. The blog report (abundant.ai/blog/frontier-rsi, 2026-12-09) open-sources 8 tasks.
  "frontier-rsi": {
    released: "2026-11-30",
    gradingNote:
      "Each trial's result is measured on the task's own metric and scored against the best valid trial any model reached. Open Benchmark Review checked all 27 tasks and found none defective (Verified).",
  },
};

export const BENCHMARK_FACTS: Record<string, BenchmarkFacts> = {
  ...RESEARCHED,
  ...Object.fromEntries(Object.entries(OVERRIDES).map(([id, f]) => [id, { ...RESEARCHED[id], ...f }])),
};

/**
 * A benchmark's facts; for a sub-board with none of its own, its main board's; for a new version with none yet, the board it supersedes,
 * which keeps how the test set and grading work but not the old release date (a new version is not as old as the first).
 */
export const factsOf = (b: {
  id: string;
  variantOf?: string;
  versionPolicy?: Benchmark["versionPolicy"];
}): BenchmarkFacts => {
  const own = BENCHMARK_FACTS[b.id] ?? (b.variantOf ? BENCHMARK_FACTS[b.variantOf] : undefined);
  if (own) return own;
  const previous =
    b.versionPolicy?.kind === "fresh" && b.versionPolicy.supersedes
      ? BENCHMARK_FACTS[b.versionPolicy.supersedes]
      : undefined;
  if (!previous) return {};
  const { released: _released, ...kept } = previous;
  return kept;
};
