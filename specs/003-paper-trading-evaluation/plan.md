# Implementation Plan: Six-Month Paper Trading Evaluation (One Stock a Day)

**Branch**: `try-speckit` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-paper-trading-evaluation/spec.md`

## Summary

Run a second, separate paper-trading book that follows the owner's own rule: each trading day one Nifty 50 stock is chosen before the open from the previous day's data (with an overnight news skip), "bought" at the 09:15 open and "sold" at the 15:30 close or at a 2% stop, using at most 40% of ₹20,000, net of costs. Three scheduled jobs rank (after the close), select (before the open) and settle (after the close, ahead of the daily report). One write-once record per day is kept in the proxy's key-value store; a pure scorecard function judges the record against the pass mark and is shown on the Track record screen and in the daily email. The existing multi-position trader is not touched. Research: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript ~5.6 (strict on); Node 24 LTS (`.nvmrc`)

**Primary Dependencies**: Existing only: React 18, Vite 6, Vitest 5, zod 4 (boundary schemas), the shared time-limited fetch helper, the existing cost and technical-score code, the email provider call the login check already uses. No new package.

**Storage**: Cloudflare KV (`NIVESH_KV`), new key prefix `eval:` with one record per day (write once); existing `paper:*` keys untouched.

**Testing**: Vitest. Pure functions are unit-tested with fixtures; proxy routes with an in-memory KV stub (as the existing proxy tests do); the scorecard against a hand-computed 100-trade fixture.

**Target Platform**: GitHub Actions scripts (Node), Cloudflare Worker, browser PWA (Track record screen).

**Project Type**: web app + edge proxy + scheduled scripts (the existing three TypeScript projects).

**Performance Goals**: Selection stored before 09:15 IST; settlement and report within 30 minutes of the close; scorecard shown in under 3 seconds (a ledger of about 150 small records).

**Constraints**: Records immutable once written; no real-order capability; no new outbound target beyond those already used (broker candles, broker news, email); every outbound call time-limited and every boundary validated (spec 002 guardrails).

**Scale/Scope**: One owner; about 250 trading days a year; ~3 small records per day; 50 stocks ranked per day.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the unfilled template, so there are no project principles to violate (task T068 of spec 002 still open). The check runs against the MUST rules of the effective standards and the observability profile under `enforcement: strict`.

| Rule (file) | Status |
|---|---|
| security.md: validate input at every trust boundary; no secrets in logs; server-side authorization on writes | Met: schemas on every write and read; writes need the shared secret; see threat model |
| security.md: server-side authorization on every request | **Deviation** for one read-only route (`GET /evaluation/report`): see Complexity Tracking |
| testing.md: ≥ 80% coverage on changed code; every acceptance scenario has a test | Planned: pure functions have fixtures for every rule in the contract; coverage gate from spec 002 applies |
| typescript-javascript.md: timeouts/AbortSignal on outbound calls; runtime validation of external data; handle every promise | Met by reusing the shared helper, zod schemas and `no-floating-promises` (spec 002) |
| node.md: LTS pinned; config validated | Met (`.nvmrc`); policy values validated by schema |
| accessibility.md: WCAG 2.2 AA on UI | Planned for the scorecard: status by text and icon, not colour alone |
| api-design.md: documented contract, versioning, error shape | Met: `contracts/evaluation-endpoints.md`, additive only |
| observability profile: structured logs, bounded labels, SLIs | Partly: log events and SLIs defined; OpenTelemetry/backend deferred (same as spec 002) |

**Gate result**: PASS with 2 recorded deviations (Complexity Tracking). Post-design re-check: unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/003-paper-trading-evaluation/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── evaluation-endpoints.md
│   └── settlement-and-scorecard.md
├── checklists/requirements.md
└── tasks.md                 # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
src/engine/evaluation/                # NEW pure logic, no I/O, no clock
├── policy.ts                         # defaults, cost rate sets (verified flag), policy resolution
├── rank.ts                           # ranking and tiebreak
├── select.ts                         # news skip, selection
├── settle.ts                         # entry, stop walk, exit, costs, closed/no-trade cases
├── scorecard.ts                      # criteria, verdict, flags
└── __tests__/                        # one test file per module + 100-trade fixture
src/lib/evaluationSchemas.ts          # NEW zod schemas for every record (shared by app, scripts, proxy)
src/lib/hash.ts                       # NEW canonical JSON + SHA-256 (tamper evidence)
scripts/run-evaluation.ts             # NEW modes: rank | select | settle (+ --dry-run, --date)
scripts/lib/evaluationStore.ts        # NEW load/save through the proxy routes
scripts/lib/evaluationAuditRun.ts     # NEW the eval:audit mode (testable, no process exit)
scripts/fixtures/evaluation/          # NEW fixture candles for dry runs
scripts/send-daily-report.ts          # EDIT: add an "Evaluation" section (reads the ledger)
server/upstox-proxy/src/index.ts      # EDIT: add /internal/evaluation/* and /evaluation/report
server/upstox-proxy/src/evaluation.ts # NEW handlers and write-once logic
src/hooks/useEvaluation.ts            # NEW reads /evaluation/report
src/components/EvaluationScorecard.tsx# NEW scorecard with per-criterion status
src/components/PaperTrackRecord.tsx   # EDIT: mount the scorecard
.github/workflows/
├── evaluation-rank.yml               # NEW 10:40 UTC weekdays
├── evaluation-select.yml             # NEW 02:50 UTC weekdays (08:20 IST); a final failure step sends the pre-open notice
└── daily-report.yml                  # EDIT: run settle before the report
package.json                          # EDIT: eval:rank, eval:select, eval:settle scripts
docs/                                 # EDIT: GUARDRAILS.md pointer; BUSINESS_USE_CASE.md pass mark
```

**Structure Decision**: Keep the existing three-project layout. New logic is pure and lives under `src/engine/evaluation/`, which the app, scripts and Worker can all import (the Worker already imports from `src/lib`). New files are used instead of editing the existing trader so that nothing in the current ledger can change.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Public read-only `GET /evaluation/report` (security.md: authorization on every request) | The Track record screen runs in the browser with no sign-in, exactly like the existing `/paper/report`; the data is simulated trades and public market data, and every write needs the shared secret and cannot overwrite. **Owner**: maintainer; **revisit**: when a sign-in exists or the evaluation ends | A secret in the browser is not secret; email-only reporting loses the scorecard in the app |
| Observability limited to structured log events and job summaries (observability profile: OpenTelemetry, alerts as code) | No telemetry backend is configured (`observability.backend` empty); same scope decision as spec 002. **Owner**: maintainer | Full OpenTelemetry needs a backend decision first |
| Single reviewer (source-control rule) | One-person repository, as recorded in spec 002 | A second reviewer does not exist |

## Guardrails Applied

| Language | Standard in effect | Source | Enforced by (CI tool) |
|---|---|---|---|
| typescript-javascript | `standards/languages/typescript-javascript.md` | default | tsc ×3, ESLint (security, `no-floating-promises`), Prettier, Vitest coverage |
| node | `standards/languages/node.md` | default | `.nvmrc`, `npm ci`, npm audit |
| react | `standards/languages/react.md` + `cross-cutting/accessibility.md` | default | eslint-plugin-jsx-a11y |
| cross-cutting | `security.md`, `testing.md`, `api-design.md` | default | gitleaks, CodeQL, npm audit, changed-code coverage gate |

**Profiles enabled**: observability · **Enforcement**: strict

## Standards & Profile Design

### Threat Model

| Data flow / component | Threat (STRIDE) | Mitigation | Test |
|---|---|---|---|
| `POST /internal/evaluation/*` | Spoofing, tampering (a forged or edited record) | Shared secret; write once with 409; schema validation; date rules (`generatedAt` before the open) | proxy tests: 401, 409, 400 per record kind |
| Stored records (KV) | Tampering, repudiation (changing history to improve the result) | Write-once keys; a SHA-256 stored with each record and verified by `eval:audit`; policy changes append with a reason and show on the scorecard. Limit: KV has no compare-and-set, and someone with direct namespace access could rewrite both record and hash | proxy tests: 409 and unchanged record and hash; audit tests: hash mismatch and missing hash detected |
| `GET /evaluation/report` | Information disclosure | Contains only simulated trades and public data; no tokens, no account data; `no-store` | test asserts no secret field and the response shape |
| Selection inputs (candles, news) | Hindsight / look-ahead (a quiet integrity failure) | Inputs dated and stored; rejection of any input at or after the open; deterministic rules | select tests with a post-open input; audit query in quickstart |
| Broker responses | Tampering, hung call | Zod schemas; time-limited fetch; on failure `no_trade` or `newsUnavailable`, never a guessed price | settle and select tests with bad payloads |
| Email notice | Information disclosure | Contains the day's status only, no token or price list | test on the message body |

### Observability Design *(observability)*

| Signal | Name | Attributes (bounded) | Purpose |
|---|---|---|---|
| log | `evaluation.ranked` | date, count | ranking produced |
| log | `evaluation.selected` | date, rank, newsUnavailable | selection made |
| log | `evaluation.no_selection` | date, reason | no trade possible |
| log | `evaluation.news_unavailable` | date | news step skipped |
| log | `evaluation.settled` | date, outcome (stop, close, no_trade, closed) | day recorded |
| log | `evaluation.closed_day` | date | holiday detected |
| log | `evaluation.costs_recalculated` | rateSetId, days | real rates applied |
| job summary | complete-day ratio, report delivered | per run | SLIs: ≥ 98% complete days, ≥ 98% reports, ≥ 98% pre-open notices |

Labels never hold a price, a headline or a token. Logs are job output and Worker log lines; dashboards and alerts as code are deferred (Complexity Tracking).

## Delivery Gates

| Gate | Owner | Mode | Status |
|---|---|---|---|
| Product (spec) | Product Owner (the owner) | block | pending |
| Design / Security / Privacy (plan) | Tech Lead + Security/Privacy | block | pending |
| QA | QA Lead | block | pending |
| Ops / Release | SRE / DevOps | block | pending |

## Rollout & Rollback

- **Rollout (ordered, one PR each)**: (1) pure engine, schemas and tests, nothing scheduled; (2) proxy routes behind the secret, deployed outside the market-hours window (03:30 to 10:30 UTC); (3) scripts and the three workflows run by hand (`workflow_dispatch`) for a few days as a **shadow run** whose records are not counted; (4) set the policy start date and let the schedule run; (5) scorecard and report section.
- **Evaluation clock**: the first counted day is the policy's `effectiveFrom`; shadow records before it are excluded from the scorecard.
- **Rollback**: disable the two new workflows and revert the report step; stored records are kept (immutable) and simply stop growing. Proxy routes are additive, so `wrangler rollback` restores the earlier version without touching the existing trader.
- **Runbook**: not yet created; to be produced by `/speckit-guardrails-runbook` before the schedule starts.

## Risks and tensions to watch

1. **The 1% worst-day mark has almost no headroom.** A full stop-out costs about 0.99% of capital (2% stop on 40% of capital, 10 bps per leg, capped brokerage). A gap below the stop, or the 5-minute resolution of the stop check, can push a day past 1%. The mark may fail on a single bad day regardless of how good the rule is. The parameters are policy values, so they can be changed with a recorded reason; the scorecard shows an early breach (research R13). Recommended: review after the first 20 counted days.
2. **Morning timing.** The selection job runs at about 08:20 IST (early on purpose: GitHub can delay scheduled runs, and a selection stamped at or after 09:15 is refused), before the owner's usual login. It therefore relies on the evening ranking and usually runs with `newsUnavailable` unless the owner logs in earlier. That is allowed by the spec but means the news skip may rarely apply; the share of days with the flag is reported.
3. **Close price definition.** The close of the 15:10 five-minute bar is used (amended 2026-11-30), not NSE's 30-minute volume-weighted official close (research R5).
4. **Holiday detection** is data-driven (no candles), not calendar-driven (research R11).
5. **Write-once on KV is best effort.** KV has no compare-and-set and replicates with a short delay. The jobs write once a day per kind, so a race is not expected, and the stored hash lets `eval:audit` show any later change. It does not defend against direct access to the namespace.
6. **Missing days are made visible, not prevented.** `eval:audit` reports any due weekday with no day record as an error; it has to be run (it is not yet scheduled).
7. **Costs stay provisional** until the owner records real rates; the evaluation can run meanwhile.
