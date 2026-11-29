# Guardrails Review: portfolio-research (uncommitted proxy changes)
**Date**: 2026-11-29 · **Base**: working tree vs HEAD (b6cb194) · **Enforcement**: strict · **Review**: 2 (after fixes for F1–F5)

No `specs/<feature>/` spec/plan/tasks exist; scope is the uncommitted diff in `server/upstox-proxy/` plus `vitest.config.ts`.

## Guardrails Applied
- Languages (inferred, config empty): typescript-javascript, node → built-in defaults
- Profiles: observability (config). identity-style checks applied because the endpoint uses a stored broker token.
- Enforcement: strict

## Tool results
| Tool | Command | Result |
|---|---|---|
| tsc | `npx tsc --noEmit -p server/upstox-proxy` | pass |
| eslint | `npx eslint server/upstox-proxy/src vitest.config.ts` | pass |
| tests | `npx vitest run` | pass: 17 files, 140 tests (11 new) |
| coverage | `vitest run --coverage` on `index.ts` | file 30% overall (the other routes are untested and pre-existing). New handler is covered except the network-error log branch (lines ~218-219). |
| SAST / secret scan / SCA | not configured in repo | missing (see F8) |

## Findings
| ID | Severity | Rule | Location | Finding | Status |
|---|---|---|---|---|---|
| F1 | BLOCKER | security.md → server-side authz on every request | `handlePortfolioResearch` | Fixed. Requires `Bearer SCAN_SHARED_SECRET` (401 otherwise) and a 10/min KV rate limit (429). | Resolved |
| F2 | MAJOR | testing.md | `src/portfolioResearch.test.ts` | Fixed. Tests cover auth, valid, cache hit, missing token, corrupt token, bad input ×4, partial failure, rate limit. | Resolved |
| F3 | MAJOR | security.md → input validation | handler | Fixed. `Array.isArray` and string checks; token and cache parses are guarded and return a structured 400/500. | Resolved |
| F4 | MINOR | node.md → handle errors | cache write | Fixed. Cached only when `errors === 0`. | Resolved |
| F5 | MINOR | observability profile | `fetchUpstoxJson` | Fixed. Logs `isin`, `source` and `status`; the test asserts the token is never logged. | Resolved |
| F6 | MINOR | source-control | package-lock.json, wrangler.toml | Lockfile churn and dev origins in production `ALLOWED_ORIGINS`. Left alone as requested. | Open (owner: user) |
| F7 | INFO | api-design.md | route | The response is unvalidated upstream JSON and the contract is undocumented. README now documents auth and rate limit. | Open |
| F8 | MINOR | security.md → SAST/SCA/secret scan in CI | repo | No scanners are configured in the repo. Not introduced by this change. | Open |
| F9 | MINOR | security.md | `overResearchRateLimit` | The limiter is global (not per client) and non-atomic in KV. It is adequate to blunt abuse, but one caller can exhaust the quota for others. | Open |
| F10 | INFO | source-control | `vitest.config.ts` | The include list now covers `server/upstox-proxy/src`. Note that the proxy tsconfig `include: ["src"]` also type-checks the test file, which relies on the root `vitest` types. | Open |

## Acceptance scenario coverage
No spec exists, so there are no scenarios to trace. The new endpoint now has unit tests for each behaviour listed above.

## Verdict
**PASS WITH WARNINGS** (blocking findings: 0). Open items are F6 (yours), F7–F10 (non-blocking).
