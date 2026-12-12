# Convex backend

| File | Purpose |
| --- | --- |
| `schema.ts` | Tables: `profiles`, `imports`, `benchmarkCreators`, `benchmarkPages`, `lineups`, `lineupLimits`, `shortLinks`, `requests`, `requestFiles`, `agentSpend`, `agentUsers` |
| `validators.ts` | The one definition of stored shapes (`indexConfig`, `section`, `profileTheme`, `chartView`). Types elsewhere are inferred from it |
| `profiles.ts` | Claim a handle, read and update a page, mint an agent token, `agentApply` for the agent API |
| `lineups.ts` | Server-checked anonymous rankings and 24-hour vote limits. `top` feeds the mix library and `forBench` feeds PriorsBench |
| `shortLinks.ts` | Anonymous short links: `create` (same path, same slug) and `resolve`, behind `/s/<slug>`. Pure checks in `shortLinkPath.ts` |
| `requests.ts` | Bug reports and requests from `/request`, and their attached files (uploaded through `/request-file` in `http.ts`, swept by `crons.ts` when never sent): public `submit` with abuse limits; `list` and `setStatus` need `REQUESTS_TOKEN`. Pure rules in `requestRules.ts` |
| `benchmarkPages.ts` | Benchmark pages their verified creators edit: public `byBenchmark`, signed-in `forEditor`, `mine` and `save`, token-checked `agentApply`; internal `grant`, `revoke`, `clearPage`, `list`, `claims`, `approve`, `decline` for Adam (`npm run creators`). Block limits in `benchmarkPageRules.ts` |
| `claims.ts` | Proving a claim on a benchmark page, its automatic review (`CLAIMS_TOKEN`), and what `/admin` reads and does (`AGENT_SERVER_SECRET`). Pure rules in `claimRules.ts` |
| `agentToken.ts` | Hashing an agent token and finding its page, shared by every agent write |
| `agentBudget.ts` | Daily spend cap and per-user request limit for the mix assistant |
| `dev.ts` | Dev-only helpers |
| `auth.config.ts` | Clerk JWT issuer (`CLERK_JWT_ISSUER_DOMAIN`) |

Dev deployment `canny-ferret-545`, production `small-eel-326`. `npx convex dev --once` pushes to dev; `npx convex deploy` pushes to production.

Adding a field to a stored index config means adding it to both `validators.ts` and `IndexConfig` in `src/engine/index.ts`: `tsc` fails until they match exactly.
