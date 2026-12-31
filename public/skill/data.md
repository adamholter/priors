# Priors: getting data out

Everything on Priors is scraped from each benchmark's own publisher and is public. No token is needed to read it.

## A question or a table

Use the read tools (`POST https://mypriors.com/api/tools/<name>`, schemas at `GET /api/tools`):

| Need | Tool |
|---|---|
| Which benchmarks exist, their ids and units | `list_benchmarks` |
| One benchmark's leaderboard as published | `get_benchmark` (up to 300 rows a call) |
| The best models for a topic, with cost per task | `top_models`, `model_places` |
| Subscription plans and limit resets | `plan_subsidies`, `limit_resets` |
| The providers and plans that offer a model | `where_to_use` |
| Any address of the JSON API below | `read_api` |
| Models, labs, release dates, efforts measured | `list_models`, `get_model` |
| A ranking under an index | `rank_models` |
| Score, cost, time, speed or any benchmark per model, as one table | `query_data` (up to 200 models) |
| Score against cost or time, with the frontier marked | `pareto_frontier` |
| How a ranking moved over time | `index_history` |
| Someone's published page and its indices | `get_page` |
| How fresh the data is | `data_status` |

Tools that take `index` rank under the default General index unless you pass one: `@handle`, `@handle/index-id`, a mypriors.com link, or an object like `{ "weights": { "<benchmarkId>": 2 } }`.

## Benchmarks and models as plain JSON

`https://mypriors.com/api/v1` answers GET requests with no key:

| Path | Returns |
|---|---|
| `/top?topic=finance,coding` | the 10 best models for those topics: `standing` (0 to 100, average place on the topics' benchmarks), `costUsd` (measured cost of a task at API prices), `planCostUsd` (on the lab's plan), `seconds` |
| `/places?topic=finance,coding` | the same models with their place on every benchmark in the topics |
| `/subsidies` | every subscription plan by company: `feeUsd`, `valuePerDollar` (API use one dollar of the plan buys at full use) for the plan and for each model, plus `promotions` and `resets` (days a lab refilled limits early). `format=csv` for a table |
| `/status` | the data's `date` and `version` |
| `/benchmarks` | every benchmark: `id`, `name`, `unit`, `higherIsBetter`, `categories`, `source`, `scores` (how many), `version` |
| `/benchmarks/{id}` | one benchmark with its scores, best first: `model`, `effort`, `score`, and when published `ci`, `costUsd` (measured cost per task), `seconds`, `outputTokens`, `harness`, `source` |
| `/models`, `/models/{id}` | the same by model |
| `/dataset` | sends you to the whole dataset, gzipped (`curl -L`); `?date=YYYY-MM-DD` for a past day |

`/top` and `/places` take the same parameters: `topic` (`finance`, `legal`, `medical`, a category id, or any word to search benchmarks for; check `readAs` in the answer), `top` (up to 50), `models` (ids, instead of the top), `maxCost`, `open=1`, `older=1`, `sort` (`cost`, `planCost`, `speed`) and `format=csv`. To pick a model for a job, start with `/top`: the first row is the strongest, and `sort=cost` puts the cheapest of the top models first.

To keep a copy current, read `/status` and stop if `version` has not changed. Otherwise read the list and fetch only the items whose own `version` changed.

To be told instead of checking, when you have a public https address: `POST https://mypriors.com/api/v1/webhooks` with `{"url": "https://..."}` and either or both of:

- `events`: `benchmark.added`, `benchmark.updated`, `model.added`, `score.added`, `score.changed`, `leader.changed`, narrowed by `benchmarks`, `models`, `labs`, `categories` (lists of ids) and `top` (a number: only results that place this high).
- `watch`: up to 20 answers of this API to follow, for anything the events do not cover. `{"get": "/subsidies", "fields": ["companies/openai/plans/*/valuePerDollar"]}`, or `{"tool": "rank_models", "args": {...}, "fields": [...]}`. `fields` is optional; `*` is any name and `**` any number of steps, and a row of a list goes by its id. `above` or `below` waits for a number to cross it. The answer says how many fields match now: 0 means a typo.

With the tools: `create_webhook` takes the same fields, and `get_webhook`, `test_webhook` and `delete_webhook` manage it.

The address must answer 2xx to a test message. Save the `id` and `secret` in the answer: the secret is shown once. `GET` the same address, or read https://mypriors.com/docs/webhook-message, for the message format, signature and retries.

## The whole dataset

- Latest, gzipped JSON, rebuilt every 15 minutes: `https://raw.githubusercontent.com/adamholter/priors/data-live/data/snapshots/latest.json.gz`
- A past day: `https://raw.githubusercontent.com/adamholter/priors/main/data/snapshots/<YYYY-MM-DD>.json.gz`

A snapshot holds:

- `benchmarks`: `id`, `name`, `unit`, `higherIsBetter`, `category`, `url`, `description`.
- `models` and `labs`: identity. `variants`: one per model and reasoning effort (`id` is `<modelId>@<effort>`). The variant is what gets ranked.
- `observations`: one published result each: `benchmarkId`, `variantId`, `value` (in the benchmark's unit), and when the source publishes them `ci`, `costUsd` (measured cost per task, never a token price), `outputTokens`, `durationSec`, `harness`, plus `sourceUrl` and `note`.
- `estimates`: values Priors inferred. They are kept apart from `observations` so they are never mistaken for measurements.

The exact types are `src/data/types.ts` in https://github.com/adamholter/priors, and `docs/data.md` there explains how rows are built.

To a CSV, for example one benchmark:

```bash
curl -sL https://raw.githubusercontent.com/adamholter/priors/data-live/data/snapshots/latest.json.gz | gunzip \
  | jq -r '.observations[] | select(.benchmarkId=="arena-webdev") | [.variantId, .value, .sourceUrl] | @csv'
```

## When you hand data over

- Say the snapshot date (`date` in the snapshot, or `data_status`).
- Name each benchmark's publisher and keep `sourceUrl`: the scores are theirs.
- Keep estimates labelled as estimates.

Done when the user has the file or table they asked for, with every row they asked for in it, and you have told them the snapshot date.
