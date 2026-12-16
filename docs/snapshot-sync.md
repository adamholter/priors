# Snapshot refresh benchmark

The original measurements below used the [IC Labs baseline](https://github.com/Itri-Cloud-Labs/priors/commit/5fdebcdd2dc6316e2a662f850575ee61bfccf0a9), which precompresses the dataset. Upstream relies on CDN compression. Both versions used the checked-in snapshot generated at 2026-12-16T04:52:20.757Z. The test ran against local production builds using Node 24.19.0 and Playwright Chromium 156.0.8078.4 with anonymous sessions.

## Requests across three tabs

Five paired runs, alternating build order. Every run had the same counts. All three tabs rendered the updated source marker in both builds. A separate paired run against upstream `c59623b1` and this change reproduced every count below.

| Scenario | Request | Before | After |
|---|---|---:|---:|
| Open three tabs | Metadata | 3 | 3 |
| One visible and two hidden for five minutes | Metadata | 15 | 5 |
| Both hidden tabs return | Immediate metadata | 0 | 2 |
| All offline for two minutes | Metadata attempts | 6 | 0 |
| All reconnect | Immediate metadata | 0 | 3 |
| A new version appears with all tabs visible | Metadata | 6 | 3 |
| Entire scenario | Metadata | 30 | 16 |
| One update | Full snapshot | 3 | 1 |

The update now needs one full download, saving two transfers per group of three tabs. For example, two transfers of the 496,899-byte prebuilt Brotli response would total 993,798 bytes. This is an illustration, not measured bandwidth. The test uses an intercepted response for the version change. Initial full page loads remain independent.

## Method and limitations

Run `BASE=http://127.0.0.1:48802 OUT=/tmp/before.json node scripts/verify/snapshot-sync.mjs` from the updated checkout against the original server. Repeat against the modified server with another port and output path. Use a fresh browser context for each trial.

The harness simulates page visibility and navigator connectivity, advances one shared clock, and intercepts metadata and update responses. The replacement uses the real packed dataset with a changed generation timestamp and a marker in the source list. The tabs share real browser storage, locks and messaging. The offline count measures attempted requests while the browser reports offline. Actual background throttling and time spent offline vary. This test measures the builder only. It does not measure signed-in profiles, battery use, production traffic or server costs.

## Behavior

- The builder checks once a minute when visible and online. Profiles keep their 30-minute schedule and pinned initial request. Both check on becoming visible or reconnecting.
- Concurrent metadata requests in a tab share one promise. Refreshes in a tab share a promise per version. A successful update replaces the five-minute navigation cache. A different server version triggers an update even if its timestamp is earlier. Request order protects the tab cache from late responses.
- Across same-origin tabs, a Web Lock serializes refreshes. Cache Storage holds a single public packed response. A tab can reuse it for five minutes after the server confirms the exact version. The entry may remain on disk until overwritten or evicted. BroadcastChannel sends a timestamp hint, never a user's custom data.
- If locks or storage are unavailable, each tab can fetch independently. Without BroadcastChannel, scheduled checks and return events still work. In-flight requests may finish while hidden.
- Failed background checks retry after approximately one minute, doubling with jitter up to ten minutes. Returning or reconnecting triggers an immediate check. The last successful ranking remains displayed.

## Cold page loads

Medians from five paired runs with fresh Chromium contexts after one warm-up round, 1440 × 1000, no throttling, on a shared host. Each cell shows before → after. Times are milliseconds. JS is the response body size in KiB.

| Route | First contentful paint | DOM landmark | Main-thread blocking | JS |
|---|---:|---:|---:|---:|
| / | 528 → 552 | 2300 → 2243 | 1923 → 1951 | 688 → 689 |
| /builder | 520 → 584 | 2283 → 2227 | 1974 → 1934 | 688 → 689 |
| /benchmarks | 672 → 680 | 511 → 513 | 202 → 244 | 293 → 293 |
| /explore | 556 → 496 | 337 → 302 | 248 → 209 | 245 → 245 |

The landmark is the first ranking row on home and builder and the first h1 elsewhere. The script sums the portion of each long task beyond 50 ms through the observation window. DOM presence can precede paint. See the [cold-load script](https://github.com/Itri-Cloud-Labs/priors/blob/5fdebcdd2dc6316e2a662f850575ee61bfccf0a9/scripts/verify/performance.mjs).

Builder first paint increased by 64 ms (12.3%) and home by 24 ms (4.5%). The first ranking row appeared 56–57 ms earlier on those pages. Timings varied even on the comparison routes. Five runs do not establish a causal change in load speed. The repeatable benefit was fewer background requests.

## First paint follow-up

The earlier first-paint slowdown did not repeat consistently. We kept the synchronization code at `cb9bc1ca` unchanged. The table shows medians in milliseconds across 15 fresh rounds per route, separate from the earlier five. Each round included the original build, the sync build and one experiment, with rotating build order. The same browser, viewport and dataset were used throughout. The two batches used different waits after the ranking appeared (1.5 s and 100 ms), so only timings up to that point are combined.

| Route | Original FCP | Sync FCP | Sync painted sooner | Original first row | Sync first row |
|---|---:|---:|---:|---:|---:|
| / | 576 | 560 | 9 of 15 | 2329 | 2303 |
| /builder | 600 | 564 | 8 of 15 | 2332 | 2336 |

Within each round, the median paired change in FCP was −12 ms on home and −4 ms on builder. The middle half of paired differences ranged from −128 to +44 ms and −104 to +60 ms respectively. These local runs support no consistent first-paint penalty or speedup. The original five-run observation remains above.

Both experiments retained 16 metadata attempts and one update download in the three-tab scenario. Neither was shipped.

| Experiment | Rounds | Route | Sync FCP → trial | Sync first row → trial |
|---|---:|---|---:|---:|
| Load the interactive builder separately | 9 | / | 596 → 584 | 2340 → 3228 |
| Load the interactive builder separately | 9 | /builder | 600 → 532 | 2407 → 2993 |
| Lower dataset preload priority | 6 | / | 512 → 610 | 2224.5 → 2393.5 |
| Lower dataset preload priority | 6 | /builder | 560 → 594 | 2253 → 2518.5 |

The split reduced JavaScript referenced by the initial HTML from 464 to 244 KiB but delayed the first interactive ranking row. Lower preload priority delayed the dataset by roughly half a second on both routes. Compare each experiment only with its concurrent sync control.

## Rollback verification

A separate Chromium check (`node scripts/verify/profile-refresh.mjs`) uses a published profile served from a local Convex fixture. It verified the pinned initial request, a scheduled update after 30 minutes, and a return to the original version after a second tab announced a rollback. The profile checked metadata before requesting the older version. Its imported source remained present at each step. This covers the public profile view. It does not exercise sign-in or editing.

A unit regression test also verified that a delayed response cannot undo a completed rollback. The three-tab builder scenario was repeated once after this fix with the same counts as above.
