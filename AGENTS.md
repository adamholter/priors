<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Priors

Personal AI-model benchmark index, live at mypriors.com. A visitor ranks a lineup of models, gets benchmark weights fitted to that ranking, then explores the leaderboard and charts as the weights change. Indices share by URL. Signed-in users publish an editable page at `mypriors.com/<handle>`. An agent skill (`public/skill/SKILL.md`) lets a user's own agent add benchmarks and edit their page through `/api/agent`.

Stack: Next.js App Router, React, TypeScript, Tailwind, ECharts, Convex, Clerk, Vitest, Playwright, and a `tsx` scraper pipeline.

## Map

| Path | What lives there |
| --- | --- |
| `src/data/` | The data contract (`types.ts`, read first), model-label normalization, snapshot loading, cost and time sources |
| `src/engine/index.ts` | Index math on the flat arrays of `src/data/columns.ts`: shares, coverage floor, effort matching, peer estimation, Pareto frontier |
| `src/lib/` | Pure helpers: URL codec (`url.ts`), chart metrics, formulas, page themes, share cards (`og.tsx`, `og-chart.ts`), imports |
| `src/onboarding/` | The ranking onboarding: matchups, review list, and the weight search (worker, optimizer, quality) |
| `src/agent/` | The mix assistant: tool loop, tools, edit solver |
| `src/components/` | UI. `chart/` charts and their option builders, `page/` profile pages and editing, `model/` |
| `src/app/` | Routes. Pages are thin: load a snapshot, render a component |
| `convex/` | Profiles, imports, recorded lineups, assistant budget. `validators.ts` defines every stored shape |
| `scripts/scrape/` | Scrapers (`sources/`), snapshot build, mix library |
| `scripts/verify/` | Browser checks against a running dev server |
| `scripts/ops/` | The scheduled scrape job |
| `data/snapshots/` | One committed snapshot per day, plus `latest` |

## Docs

Read the one for the area you are changing. Update it in the same change when behavior moves.

- `docs/data.md`: data contract, model identity, scrapers, index math, URL and stored configs.
- `docs/charts.md`: rankings, chart kinds and settings, highlights, the no-clipping rule, exports.
- `docs/pages-and-sharing.md`: routes, profile pages and editing, benchmark pages by their verified creators (embeds), themes, share cards, link previews, labs.
- `docs/onboarding.md`: the matchups, the review list, the weight search and its scoring.
- `docs/assistant.md`: mix assistant, edit solver, spend caps, the agent API and skill.
- `docs/design.md`: tokens, type, light and dark, copy and style rules.
- `docs/logos.md`: lab logos (`public/logos`, `src/data/lab-logos.ts`), their dark-mode rule, lab chart colors, sources, adding a lab.
- `docs/operations.md`: environments, checks and deploys, the scrape job, sign-in, analytics, browser storage.

## Rules that must hold

- A variant (model + reasoning effort) is the ranked unit. Unknown model labels are excluded, never guessed.
- Scores are used as published. Nothing is stretched so the leader reads 100.
- Cost means measured cost per task, never token price.
- Every benchmark comes from a live scraper. No frozen datasets.
- The lineup fit only sets benchmark weights. It never excludes models, and an unlisted model must never land in the top 5.
- Pages never store model lists. Hiding models writes `excludeModels`, so new models appear on their own.
- `convex/validators.ts` is the one definition of stored shapes, and every write goes through `storableIndex()`.
- Chart text never clips. See `docs/charts.md` before touching grids or labels.
- Never hardcode a hex color in a component. No taglines, pills, chips or gradients. No em dashes in copy.
- OpenRouter is called server-side only, behind the spend caps in `convex/agentBudget.ts`.
- Do not move `scripts/ops/daily-scrape.sh`: a launchd job runs it by path.

## Commands

- `npm run dev`: dev server. The main checkout uses port 48740 (`npx next dev -p 48740`); give each worktree its own port.
- `npm test`: Vitest (engine, normalizer, optimizer, solver, scrapers, share cards).
- `npm run format`: Prettier over the repo. `npm run check:format` only checks.
- `npm run check:types`: the type check to run while working (tsc-rs, about a second; `npx tsc` takes 6 to 32). GitHub CI also runs the reference `tsc`.
- `npm run ci`: route types, tests, types, ESLint. This is the deploy gate.
- `npm run validate`: `ci` plus a production build. A push to `main` runs all of it, and the browser checks, on the exact commit (`.githooks/pre-push`), and GitHub runs them on every pull request. Do not run it just before either. The hook is per clone: if `git config core.hooksPath` does not print `.githooks`, run `git config core.hooksPath .githooks` once.
- `BASE=http://localhost:<port> node scripts/verify/smoke.mjs`: every route plus the onboarding end to end, in a headless browser. Other checks in `scripts/verify/` take the same `BASE`.
- `npm run shot -- /models /builder [--dark] [--click SEL] [--eval JS]`: desktop and phone screenshots from `BASE` (or `--base https://mypriors.com`), taken as soon as each page stops changing, with the HTTP status, sideways scroll and console errors. Use it to look at a page instead of writing a Playwright script.
- `npm run build && npm run e2e`: serves the production build and runs `smoke.mjs` plus `interactions.mjs` (the builder's controls: model checkboxes, effort row, default view, point card, and link parity: for each setting it asks `/og?...&c=cost&debug=points` for the points the card would draw and compares them with the chart's `data-points`). CI runs it as its own job.
- **A bug fix owes a test only when it broke a rule that must hold, or logic that can go wrong again without anyone seeing it** (index math, model identity, the URL and stored shapes, cost and time sourcing, link parity). That test goes in a Vitest file beside the code: fix the bug, then watch it fail without the fix. Look for a case to extend before adding one. Cosmetic and one-off browser bugs (copy, spacing, a control on one page) are checked by hand and get no test. `scripts/verify/interactions.mjs` stays a short list of walks: add one only for a flow that has none.
- `npm run assistant-eval -- [--repeat 2] [--cases a,b]`: the assistant's eval on GPT-6 Luna (the model it runs on), needs `OPENROUTER_API_KEY` in `.env.local`. Real money: the grader is Claude Sonnet, so `--repeat 2` over every case costs $0.30 to $1. `--no-grade` runs only the hard checks, for about $0.03. **Before pushing any change under `src/agent/`, to the assistant's prompt or tool specs, or to data the tools read, run `--repeat 2 --no-grade` on every case, then grade only the cases you added or changed (`--cases a,b`). Keep the whole task under $0.50, and do not ship a drop.** Every new capability and every bug found in the assistant gets eval cases first, including rough names, impossible asks and multi-step tasks. See `docs/assistant.md`.
- `npm run board:try -- <url>`: how to add a leaderboard. Prints its rows, the model each label lands on, and what to paste: config, catalog entry, facts and size. Nothing is written.
- `npm run name-check -- "Gemini 4 Hydrogen"`: which model a name lands on. Run it for every new model name.
- `npm run scrape -- --date YYYY-MM-DD [--only aa,openrouter]`: build a snapshot.
- `npm run library -- --date YYYY-MM-DD`: rebuild the mix library.
- `npx convex dev --once`: push schema and functions to the dev deployment.

## Working here

- **Cloudflare migration:** `npm run cf:build` builds the Workers adapter with the trimmed app settings in ignored `.env.cloudflare.production`. Refresh that file with `npx vercel env pull .env.cloudflare.production --environment=production --yes`. `npm run cf:preview` serves the Workers runtime on 48742. `npm run cf:deploy` runs CI, deploys Convex when `CONVEX_DEPLOY_KEY` is present, builds locally, uploads app secrets, and deploys with Wrangler. It takes a deployment lock and does not trigger a Vercel build. Use the same local command for frequent deployments. Keep production on Vercel until every parity gate passes. See `docs/operations.md` for migration status and rollback.

- `main` moves all day: a scheduled job pushes data snapshots to it from `~/priors-scrape`. Never work in that checkout, and never commit a file under `data/`: only that job does. Work in a worktree and rebase before shipping.
- **A fix is done when it is live.** When Adam asks for a fix or a change, ship it in the same turn: check what you changed (the tests of the files you touched with `npx vitest related --run <files>`, `npx next typegen && npm run check:types`, and the page itself in a browser), commit, rebase on `origin/main`, push to `main` (the pre-push hook runs every test, the build and the browser checks and stops the push if one fails), run `npm run ship:wait -- --path /models --text "words the page now shows"` (waits for CI and the Vercel deploy together, stops at the first failure with its log lines, then checks the live page; do not write a polling loop), then report. A push is not done while CI is red. Do not stop to ask "should I deploy?". This overrides any broader "do not deploy unless asked" rule from outside this repo.
- Ask before shipping only when the change would delete or rewrite stored user data, or when Adam said to hold it.
- A design question, or the word "lab", gets a lab: three or four switchable variants on the real page under `/lab/`, run locally. **A lab is never live:** push nothing to `main` until Adam picks, and give him a localhost link. Then ship the winner and delete the lab and the losing variants.
- Prettier owns the formatting: run `npm run format` before you commit (the pre-push hook and CI check it). Lint warnings fail too. Keep a file to one job: when a component grows a second one, or passes about 500 lines, move that part to a file beside it. Never copy a block between pages: chart settings come from `indexChartSettings` (docs/charts.md).
