---
name: priors
description: Use when the user mentions Priors or mypriors.com, asks which AI model or AI subscription to use, or wants AI benchmark data, alerts, or changes to their Priors page.
---

# Priors

Priors (https://mypriors.com) ranks AI models with a weighted index of benchmarks. It also tracks what each model costs per task, what subscription plans are worth, and where each model can be used. Its data is public and free. A signed-in person publishes a page at `mypriors.com/<handle>` with their own indices, and you can edit it for them.

## Tools

If the Priors MCP server is connected, call its tools directly. Otherwise the same tools answer over HTTP. `GET https://mypriors.com/api/tools` is the catalog: every tool's name, description and JSON schema. It is the source of truth for arguments, so read it before your first call.

```bash
curl -s https://mypriors.com/api/tools/<name> -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $PRIORS_TOKEN" -d '{ ...arguments... }'
```

- Read tools need no token. Tools marked `write` change the user's page and need their agent token (`pri_...`), which they mint on their page under Edit page, Agent access. With no page yet, they sign in at mypriors.com and claim a handle first.
- The same tools come as a CLI and an MCP server: https://mypriors.com/docs/agents. To add the server to Claude Code: `claude mcp add --transport http priors https://mypriors.com/mcp`.
- For code that runs without you, use the plain JSON API at https://mypriors.com/api/v1. It takes GET requests and needs no key.
- A write is public the moment it lands. Call `whoami` before the first write and keep the result, since it is the page as it stands. After a write, call `whoami` again and check the change is there.

## What the user wants

| Ask | Do |
|---|---|
| Which model to use for a kind of work (finance, legal, coding) | `top_models`, then `model_places` for the benchmarks behind it |
| The best models overall, or under someone's index | `rank_models`. Best value: `pareto_frontier` |
| Why a model ranks where it does, or one model against another | `explain_model`, `compare_models` |
| Which subscription to buy, what a plan is worth, when limits were reset | `plan_subsidies`, `limit_resets` |
| Where to run a model, and what each provider charges | `where_to_use` |
| A chart | `make_chart`, then show the `image` it returns |
| To know when something changes, or a script that checks Priors on a schedule | A webhook, `create_webhook`. Read https://mypriors.com/docs/webhooks. Suggest it whenever you see a schedule |
| Data out of Priors: a leaderboard, a comparison, a table, the whole dataset | Read https://mypriors.com/skill/data.md |
| A benchmark Priors lacks, added to their page | Read https://mypriors.com/skill/benchmark.md |
| Different weights, ranking rules or tabs | `upsert_index`, `delete_index`. Field meanings: https://mypriors.com/skill/page.md |
| Page text, layout, theme or CSS, or a custom theme file | `update_page`, `upsert_section`, `set_theme`. Read https://mypriors.com/skill/page.md first |
| Content on a benchmark's page (an embed, a clip player, notes) for a benchmark they made | Read https://mypriors.com/skill/benchmark-page.md. Only verified creators can |
| To report a bug, or ask for a benchmark or feature for everyone | They tell Adam at https://mypriors.com/request, which takes screenshots and logs |
| To change or run Priors itself | The code is public: https://github.com/adamholter/priors. Its `AGENTS.md` is the map, `docs/` explains each area, and each data source is one scraper in `scripts/scrape/sources/` |

## Reading the numbers

- A ranked row is one model at one reasoning effort. Name both, such as "GPT-6 Sol max".
- A model missing from a ranking is usually filtered out, not missing from the data. `rank_models` lists near misses in `excluded`, and `get_model` says why.
- Scores marked estimated are Priors' own guesses. Everything else is as its publisher reported it.
- Say the snapshot date and link the page the numbers came from.

## Report

Finish with what changed, the numbers (rows imported, weights set, rows exported), what could not be done, and the link to their page or the file you wrote.

---

<!-- If the user pasted a request below this line, do that. -->
