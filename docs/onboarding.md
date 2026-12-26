# Onboarding

Visitors at `/rank` rank a lineup of models; the search then finds the benchmark mix that agrees with them. The lineup is the default index's top 16 (`defaultLineup(snapshot, 16)`). It has three stages: the calls, the review list, the search.

**The look is the face-off** (Adam's pick from a three-variant lab, 2026-12-05): one decision fills the screen. The matchup is the page split down a seam, each half washed in its lab's color; the review list stacks the same washes as strips; the search draws a line from where you put each model to where the evidence puts it, and the lines flatten as it fits. Colors are site tokens or a lab color handed in as `--lab`, so site themes and dark mode need nothing extra.

| File | What it draws |
| --- | --- |
| `Onboarding.tsx` | All the state and actions: stages, saved progress, the search worker, the dialogs |
| `BracketDuel.tsx` | The matchups (not `Bracket.tsx`: that clashes with `bracket.ts` on case-insensitive macOS) |
| `Review.tsx` | The review list |
| `FitStage.tsx`, `Slope.tsx`, `SearchMonitor.tsx` | The search and its result |
| `Finish.tsx`, `PublishStep.tsx` | The finish |
| `Intro.tsx`, `EvidenceDialog.tsx` | How it works; Choose models and About the evidence |
| `view.ts` (tested), `list-hooks.ts`, `parts.tsx`, `onboarding.css` | Drag, list and line arithmetic; list behaviour; shared pieces; styles |

**Names are never cut off.** In a matchup, names over 20 and 32 characters set smaller (`nameStep`). The review list and the search view give every row the height of the tallest name (`useRowHeight`), on phones too, where the search view names models on both sides and stacks each score over the place you gave it. Check changes here with a long-named model at 320px.

## The calls

**The first page.** One screen with nothing to scroll down to: the question, a segment per call, the two halves (logo, name, lab), Undo, Not sure and Rank a list instead, and under them See the data. Undo appears after the first call. "Rank a list instead" ends the calls and opens the review list with them kept. About the evidence and Privacy sit in a quiet footer. No step line on this stage, and no running list of models.

**Smart sprint (normal case).** With ranking evidence for today's snapshot (`rankingEvidence` in `evidence.ts`, built from the precomputed mix library; production reads the live `latest.library.json.gz`, since a build has no copy of today's), `runAdaptive` in `adaptive.ts` asks the pairs the evidence is least sure about, weighted toward the top, at most 6 calls (`SMART_CALLS`). Same-family versions and pairs implied by earlier answers are never asked. It can finish before the cap.

**Plain bracket (fallback, no evidence).** `bracket.ts`, at most 10 calls (`BRACKET` in `Onboarding.tsx`): the top 5 seeds are sorted with a merge bracket (before each merge the weakest of the stronger group meets the best of the other, so agreeing settles a merge in one call), then each of the next 5 seeds challenges the current #5. A winner is placed by binary search and bumps #5 out. Seeds 11 to 16 keep index order. Agreeing with the index takes 9 calls; at the cap, remaining matches follow index order.

The UI for both is `BracketDuel.tsx`. Each call is one of the two halves or Not sure: tapping a half, dragging toward the better model, or ← → ↓ (Backspace/Z undoes). Dragging only ever means choosing: from the first few pixels the half being dragged toward grows, gains an indigo outline and a ✓ Better mark, the other recedes; past 72px it locks (indigo, haptic tick). Releasing early cancels. On commit the winner takes the width and the loser closes before the next pair. Not sure is a button only (no swipe-up). The first matchup plays a one-time lean on both models, so neither looks picked. Not sure defers that pair to seed order; pairs implied by earlier calls are never asked (optional double-checks of inferred pairs are off by default). Contradictions (loops) are resolved by the order breaking the fewest calls, closest to the index. The bracket is a pure replay of the answer list, so undo drops the last answer; progress persists in `localStorage["priors:bracket"]`. "Let the index decide the rest" answers the remainder with Not sure. Finishing the calls stops at the review list (see below). "Rank the list instead" skips straight to the list. The fit's priority baseline stays the default lineup. The badge on the seam is in Newsreader italic, from a file with only its five characters (`v s ‹ › ?`, `src/app/fonts/newsreader-italic-badge.woff2`, 2 KB instead of 144): cut from Google's Newsreader Italic with fontTools, weight fixed at 400, optical size kept. New characters there need a new cut.

## The review list

The sprint cannot ask every matchup, so finishing the calls stops at the review list under "Does this look right?". The primary button is "Looks right, find my index". "Compare more pairs" reopens the matchups with the earlier calls kept and up to 6 more (`MORE_CALLS`; any unsettled pair may be asked, and drag edits carry over as settled calls).

Reorder models with pointer dragging, arrow controls, or keyboard arrows. From 900px the list is two columns, top to bottom then across, and left and right arrows move a model a whole column; the stylesheet places rows from each one's index, so the server draws it right. On touch screens, drag the grip; the rest of each row remains scrollable, and a tapped row shows its arrows. Choose models changes the lineup. Escape cancels a drag or dismisses a dialog. The way on (and Compare more pairs) stays pinned to the bottom of the window. A visitor with a saved order and no sprint gets Rank in pairs beside Focus.

## The search

A web worker (`fit.worker.ts`) searches benchmark weights and calculation settings, reports candidate progress, and simplifies the best fit. Stop & reorder terminates the worker and preserves the preferred order. The result opens `/builder` with the fitted configuration encoded in the URL. The lineup only determines weights; it never becomes an `excludeModels` filter on the index.

Only the selected lineup enters the fitting objective. The initial lineup is a baseline, so reversing an existing comparison or adding a model creates explicit priorities. The optimizer first minimizes missing models, then violations of explicit priorities from the top down, then top-weighted disagreements across the rest of the selected lineup. Comparisons use inverse squared rank weighting, so a mistake near the top costs more than one near the bottom. Benchmark count, affinity penalty, estimation share, and evidence quality break ties after ranking fit. Unselected models cannot offset a selected-model disagreement.

**Focus.** In the review list the user picks one of four presets (`src/onboarding/focus.ts`, `FOCUSES`); the choice persists in `localStorage["priors:focus"]` and rides along on the result URL as `focus=` (ranking ignores it).

| Focus | Strong categories | Starter mix |
| --- | --- | --- |
| Capabilities (default) | coding, agentic 1.0, professional .8, science .6 | DeepSWE 1.1, Terminal-Bench 4, ARC-AGI-3, Tau3 Banking, HLE |
| Knowledge | knowledge 1.0, long-context .6, professional and science .5 | AA-Omniscience, HLE, GPQA Diamond, MLCR, SimpleBench |
| Problem solving | reasoning, math, science 1.0, games .5 | ARC-AGI-3, FrontierMath T4, HLE, SimpleBench, DeepSWE 1.1 |
| General | everything 1.0 | balanced mix of the above |

Unlisted categories get multiplier 0.15. `focusMultiplier(focus, category)` maps a benchmark to its weight.

**Displayed fit.** `fitScore(target, scores, benchCount)` in `optimizer.ts` is the headline number, recomputed on every candidate:

```
wrong      = Σ over wrong pairs (i = 0-based target rank of the model that should be above): 25/√(i+1)
             (a model missing from the ranking counts as wrong against every other model)
thin       = 5 · Σ_correct w·max(0, 1 − gap/3) / Σ_correct w,   w = 1/(i+1) over adjacent pairs (0 if none)
complexity = 5 · clamp((benchCount − 4)/8, 0, 1)
fitScore   = clamp(100 − wrong − thin − complexity, 0, 100)
```

A 14-model lineup with 4 benchmarks and wide gaps: perfect → 100; swapping #1↔#2 → ~75; #7↔#8 → ~90; #13↔#14 → ~93; perfect with 12 benchmarks → 95; perfect with hair-thin gaps → ~97.5. Mistakes near the top cost the most, thin margins and extra benchmarks cost a little. An incomplete search explicitly reports "No matching configuration found" and shows the disagreements. It is a bounded heuristic search, not a proof that no mix exists.

**Benchmark quality** (`src/onboarding/quality.ts`): eight parts, each 0 to 100, weighted by `QUALITY_WEIGHTS` (headroom 20%, test set 20%, recency 10%, grading 15%, new models 10%, size 10%, efforts 5%, breadth 10%), then `QUALITY_ADJUST` points (+15 preferred, +15 verified by Epoch AI, −25 superseded, −20 results older than the current frontier), clamped 0 to 100. `benchmarkQuality` returns both the final `score` and the unadjusted `baseScore` (the eight weighted parts alone) with `factors` (each part's score, weight, points, a few-word answer to its question (`summary`, "Public", "16 models") and a sentence on what it rests on for that benchmark) and `adjustments`; the directory (with a Bonuses and penalties toggle, on by default), a benchmark's page (showing both before and after) and the methodology page all read those, so none can drift from the math. Server code reads `defaultQuality(snapshot)`, the default cohort's result kept once per loaded snapshot; `benchmarkQuality` itself is not cached.
- **Headroom** uses each model's best normalized score. For a top-quarter mean of `m` on the 0 to 100 scale, room to improve scores `100 − m² / 100`. This makes a change near the ceiling count more than the same change near the floor. Headroom is 75% room and 25% spread between best and worst. A spread below 5 caps the result at 35. Missing scores or an unknown scale get 50.
- **Test set** (since 2026-11-19): whether the scored tasks are public, from `src/data/benchmark-facts.ts`. `TEST_SET_SCORE`: private 100, partly private 70, public 30, unknown 50. A set whose questions are replaced on a schedule (`refreshed`) uses `REFRESHED_SCORE` (public 65, partly private 85). Before this a fully public benchmark was not docked at all (Terminal-Bench 4 on Artificial Analysis sat at 100).
- **Recency** measures how long labs have had to optimize for this version since its release. `RELEASES` has the verified dates and sources. The fallback is the researched date in benchmark-facts. An unknown date gets 50.
- **Grading** uses hand-set `OBJECTIVITY` where given, then `GRADING_SCORE` by method. Fixed checks score 85, mixed methods 70, a model judge 60, a human panel 55, a single author 50 and votes 40. Mixed methods can be fully automated, as with exact matches and a model judge. Use `gradingSummary` to name the methods on the card. Self-reports lose 10. Where no method is known, the unit and description supply an estimate.
- **New models**: `benchmark.newModels.score` when the snapshot build measured it (`src/data/new-models.ts`, docs/data.md "New-model speed"); otherwise the share of the 10 default lineup models it has measured.
- **Efforts** (since 2026-11-20, Adam: testing a model at several reasoning efforts tells more): of the models a benchmark measured that come in two or more named reasoning efforts anywhere in Priors (a model's unnamed `default` setting does not count), the share it measured at two or more of them, with full credit at `EFFORTS_FULL_AT` (50%). Fewer than three such models scores 50. A benchmark with `effortBasis: "averaged"` tests several efforts and publishes their average, so it scores 100.
- **Breadth**: `100·min(1, modelsMeasured/40)`.
Stars and the count of published pages using a benchmark are not part of quality. They lift the directory's recommended order (`src/lib/benchmark-recommended.ts`).

`PREFERRED` (shown as "Priors Recommended", `RECOMMENDED_NAME`, with a badge on its directory row and benchmark page that says why it gets +15): Singularity Index (an index, so the weight search never uses it; the title menu shows the mark too), SimpleBench, BullshitBench v2, HLE-Diamond, FrontierMath Tier 4 v2, ProgramBench v1, MazeBench (no tools; it also keeps Epoch's +15), GameFeel v1.5.3 (70,000 tasks) and its Reverse Evaluation v1.5.3 (18,000 tasks), and FrontierCode 2.0-AA. ARC-AGI-3, DeepSWE 1.1, Terminal-Bench v4-AA and AA-Omniscience were on it until 2026-11-24. `SUPERSEDED`: Terminal-Bench v2.1, ARC-AGI-1/2, DeepSWE 1, MATH-500.

**Affinity** `= quality/100 · focusMultiplier` (0–1) steers the whole search: restart seeding samples benchmarks ∝ affinity, coordinate descent iterates them in descending affinity, the random walk draws ∝ affinity, and the surrogate's preference term penalizes `Σ share·(1 − affinity)`. All four focus starters seed candidate basins (the selected focus goes first), so a lineup whose best mix sits outside the chosen focus still has a nearby start.

**Library seeding.** `scripts/scrape/library.ts` (`npm run library -- --date <date>`, also run automatically at the end of `build.ts` and by the scheduled scrape) samples ~300 affinity-weighted mixes of 4–8 benchmarks per focus, computes their full-pool rankings, greedily keeps ~20 that maximize quality while staying Kendall-tau-diverse (≥0.15 apart), always includes the focus starter, and, when Convex is reachable, refits the top recorded lineups. It writes `data/snapshots/<date>.library.json.gz` + `latest.library.json.gz`, served via `GET /api/library?date=`. Onboarding asks for its own snapshot's date when a search starts, so a cached copy from another day is never offered to it. The CDN keeps a found library for a minute, plus up to five while a new copy is made, under the `priors-data` tag a data publish drops; a missing one is `no-store`; the worker scores each stored mix by pair agreement against the requested lineup and verifies the top three directly. Library misses, stale dates, or new models absent from a stored ranking simply count as missing: seeding degrades gracefully to live column computation. Exact verification always runs the live snapshot.

**Time budget.** The search is wall-clock bounded: 30 s soft / 60 s hard (`budgetMs` option, defaults `{soft: 30_000, hard: 60_000}`). Surrogate screening and annealing run while the soft window is open; verification, refinement, and simplification stop at the hard cap. Exact evaluations are memoized on normalized weights + settings.

**Lineup recording.** Ranking, exploring and sharing work without an account, even if cookies or the vote service are unavailable. When Convex is configured, the client asks `POST /api/rank` for a signed, first-party HttpOnly cookie on entry. On completion it sends the requested order, focus and fit in the background. The server checks the cookie, origin, snapshot, distinct models and weights, and derives a daily network key from the hosting provider's address header. IPv6 uses the /64 prefix. Only the server calls `lineups.record`, with the shared server secret. In one Convex transaction it allows one accepted ranking per 24-hour cookie, three per network per UTC day and 300 across the site per rolling hour. Only accepted votes reach `lineups.top`, `count` and `forBench`. The two hashes live separately in `lineupLimits` and expire after 24 hours. PriorsBench still collapses repeated lineups and discounts unusually busy days.

Search pipeline per settings row (`SETTINGS`): build single-benchmark surrogate columns (from the library when available, else live), screen affinity-seeded restarts, then verify the top finalists plus every seed mix against the full engine. Exact-stage annealing runs next: it accepts temporary setbacks, cools and reheats, and restarts from distinct verified basins. It is followed by fine-weight polishing at 0.1 precision (matching URL serialization), per-settings refinement, a full-engine coordinate pass, and final simplification that drops benchmarks which no longer help. The displayed incumbent remains the best verified fit throughout. Exact candidates are always evaluated against the full model pool, so the published index reproduces the displayed ranking.

## The result

The finish (`Finish.tsx`) takes the whole screen 0.9 s after the search ends: your number one on its lab's color with where you part from the baseline, beside the ranking card. Guests go straight to the fitted leaderboard with "Explore your index". Sharing the image or link needs no account. "Publish a page" opens the optional name field and "Sign in & publish". The chosen name waits in `priors:publish` for 15 minutes (`publish-intent.ts`). Only the sign-in started by that button carries the mark that lets `/claim` publish without asking again. Signing in for another reason publishes nothing. For signed-in visitors, "Publish & explore" remains first and "Explore privately" still opens the builder. An account with a page gets a tab on that page. Closing the finish leaves the same main action under the lines and in the phone dock, plus a way back to sharing and publishing. Without accounts configured, the publishing controls stay hidden. Visitors arriving from a published profile also see how similar their ranking is to that page's. Returning visitors at `/` go straight to the builder. "Just want the data?", a row with a See the data button under the matchup, opens the builder on the Artificial Analysis mix (`defaultPriorsMix`) without ranking; the builder then saves the mix cookie, so `/` skips the onboarding from then on.

## The search panel

The search view is your order and the best fit side by side with a line between each model's two places (`Slope.tsx`). A line in its lab color at full strength is level: the model is where you put it. A line to a model out of place is the same color, thin and faded, never a red dashed line (on 2026-12-05 an early or poor fit was a wall of them); the red `#n` beside the model says where you put it, and `✓` that it is there. A mouse over a row, or a tap on one, follows its line. Beside the lines (above them on phones) `SearchMonitor.tsx` shows the fit, how many models are in place, every candidate test (lit when in the mix, ringed while the search tries it) and one status line, which changes on a fixed beat (`useTicker`, about 2.3 s with slight variation and a roll between lines): a new search message when one is waiting, otherwise a stock line for the phase. The mix forms under it. Phones pin Stop & reorder, then the way on, to the bottom of the window.

## Product rules

- The lineup fit only determines benchmark weights. It must never silently exclude non-lineup models from exploration.
- An unlisted model must never land in the overall top 5: the fit's loss ranks top-5 intruders above any order error, and a fit with intruders is not an exact match.
- The default lineup (`defaults.ts`) is computed from the current snapshot under `defaultPriorsMix`: the newest AA Intelligence Index, built from its component evaluations at AA's weights (`Benchmark.components`, fitted by the scraper) with every component required, so it ranks exactly AA's models and shows per-evaluation strengths. Without components it falls back to the composite. It is never a hand-edited list.
- `npm run library` pre-fits the default lineup and popular lineups into `fits` in the library, so the default fit stays exact. The client verifies stored fits first and stops searching once exact. Fits carry forward between builds; `--seed <json>` bootstraps one. The scrape raises a notification on `DEFAULT_FIT_MISSING`.
- A completed fit sets the `priors:mix` cookie, which `/rank` reads to start a returning visitor from their own mix. `/` is the data page for everyone.
