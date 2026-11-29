---

description: "Task list for Six-Month Paper Trading Evaluation (One Stock a Day)"
---

# Tasks: Six-Month Paper Trading Evaluation (One Stock a Day)

**Input**: Design documents from `/specs/003-paper-trading-evaluation/`

**Prerequisites**: plan.md, spec.md, research.md (R1 to R15), data-model.md, contracts/ (evaluation-endpoints, settlement-and-scorecard), quickstart.md

**Tests**: Required (guardrails constitution). Every acceptance scenario has a test task (see the traceability table at the end). Write each story's tests first and see them fail.

**Organization**: Grouped by user story. Shipping order follows plan.md rollout: engine and schemas, then proxy, then scripts and workflows (shadow run), then policy start date and schedule, then UI and report.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on unfinished tasks)
- **[Story]**: US1 daily trade recorded · US2 no hindsight and traceable · US3 scorecard · US4 daily report · US5 provisional costs
- Paths are repo-root relative. Guardrail-driven tasks name the rule in parentheses. Field citations name `data-model.md` and the exact `Entity.field`.
- Run `vitest` from PowerShell on Windows (see `docs/GUARDRAILS.md`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Make sure the existing toolchain covers the new files, and record the plan's deviations.

- [X] T001 Confirm the three type-check projects, ESLint, Prettier and the Vitest coverage include list cover `src/engine/evaluation/**`, `src/lib/evaluationSchemas.ts`, `scripts/run-evaluation.ts`, `scripts/lib/evaluation*.ts` and `server/upstox-proxy/src/evaluation*.ts`; exclude `scripts/fixtures/**` from coverage and lint-as-source; edit `vitest.config.ts`, `tsconfig.scripts.json` or `eslint.config.js` only where something is missed (typescript-javascript.md: linter and formatter in CI) — verified: all three type checks, ESLint, Prettier and the coverage include list already cover the new paths; no config change needed
- [X] T002 [P] Add npm scripts `eval:rank`, `eval:select`, `eval:settle`, `eval:audit` and `eval:policy` to `package.json`, each calling `tsx scripts/run-evaluation.ts <mode>` — `eval:rank`, `eval:select`, `eval:settle`, `eval:audit`, `eval:policy` added; only `audit` is implemented so far, the others exit 2 with a message
- [X] T003 [P] Add rows to `docs/guardrails-exceptions.md` (with expiry within 90 days) for the public read route `GET /evaluation/report` and for observability limited to log events (plan.md Complexity Tracking; security.md deviation recorded) — two rows added to `docs/guardrails-exceptions.md` (public read route; observability scope), expiry 2027-02-27

**Checkpoint**: `npm run typecheck && npm run typecheck:proxy && npm run typecheck:scripts && npm run lint` still green.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Records, storage, data access and helpers that every story needs.

**⚠️ CRITICAL**: No user story starts until this phase is complete.

- [X] T004 [P] Write tests in `src/lib/evaluationSchemas.test.ts`: for each record (policy entry, cost rate set, ranking, selection, day record with trade) a valid fixture is accepted, a missing required field and a wrong type are rejected, unknown extra fields are tolerated, and issue output carries paths and codes only (security.md: validate at the edge) — also covers `LedgerResponseSchema`; the cost rate set lives in code (not stored), so it has no storage schema
- [X] T005 Implement the schemas in `src/lib/evaluationSchemas.ts` using `parseBody`/`parseUpstream` conventions from `src/lib/validate.ts`. Constraints are those in data-model.md: `Policy.effectiveFrom`, `Policy.reason`, `Policy.capital`, `Policy.positionFraction`, `Policy.stopFraction`, `Policy.slippageBps`, `Policy.minTrades`, `Policy.maxDayLossFraction`, `Policy.maxDrawdownFraction`, `Policy.rateSetId`; `Cost rate set.id`, `Cost rate set.asOf`, `Cost rate set.verified`, `Cost rate set.rates`; `Ranking.date`, `Ranking.basedOnDate`, `Ranking.generatedAt`, `Ranking.universe`, `Ranking.entries`, `Ranking.tiebreak`; `Selection.date`, `Selection.status`, `Selection.symbol`, `Selection.rank`, `Selection.skipped`, `Selection.newsUnavailable`, `Selection.reason`, `Selection.generatedAt`, `Selection.rankRef`; `Day record.date`, `Day record.kind`, `Day record.reason`, `Day record.trade`, `Day record.index`, `Day record.settledAt`; and the `Trade` fields `Trade.symbol`, `Trade.quantity`, `Trade.entryBar`, `Trade.exitBar`, `Trade.entryPriceRaw`, `Trade.entryPrice`, `Trade.exitPriceRaw`, `Trade.exitPrice`, `Trade.stopPrice`, `Trade.endedBy`, `Trade.rateSetId`, `Trade.slippageBps`, `Trade.costs`, `Trade.gross`, `Trade.net` (depends on T004) — in `src/lib/evaluationSchemas.ts`; added the net-reconciliation rule (gross − costs = net) and the basis-day-earlier rule. `Day record.index` is required for a trade day only
- [X] T006 [P] Write proxy tests in `server/upstox-proxy/src/evaluation.test.ts` using the in-memory KV stub: write without the secret → 401; valid write → 200; second write for the same kind and date → 409 and the first record unchanged; invalid body → 400 with `{path, code}` only; policy append with an earlier `effectiveFrom` or without a reason → 400; a `trade` dated in the future → 400; `GET /evaluation/report` returns the shape in `contracts/evaluation-endpoints.md`, sets `Cache-Control: no-store`, skips an invalid stored record and logs `kv.invalid_value`, and contains no secret — extended for audit support: stored hash, the ledger endpoint, pagination, unparseable stored values; 15 tests in `server/upstox-proxy/src/evaluation.test.ts`
- [X] T007 Implement `server/upstox-proxy/src/evaluation.ts` (handlers, write-once check, key layout `eval:rank|selection|trade:<date>` and `eval:policy`, prefix listing for the report) and add the routes to `server/upstox-proxy/src/index.ts` per `contracts/evaluation-endpoints.md`; use `parseBody` and `readStored`, never touch `paper:*` (security.md: server-side authorization on writes; api-design.md; depends on T005, T006) — `server/upstox-proxy/src/evaluation.ts` plus two route lines in `index.ts`; stores a SHA-256 beside each record (analysis finding S1); policy entries are one write-once key per effective date
- [X] T008 [P] Write tests in `src/engine/evaluation/__tests__/calendar.test.ts`: next trading weekday (Friday → Monday), IST open time 09:15 comparison, a timestamp at or after the open is "not before the open" — in `src/engine/evaluation/__tests__/calendar.test.ts`
- [X] T009 [P] Implement `src/engine/evaluation/calendar.ts` (pure; no clock access, time passed in) (depends on T008) — `src/engine/evaluation/calendar.ts` also holds the due-day rule used by the missing-day check (analysis finding G1)
- [X] T010 [P] Implement `src/engine/evaluation/policy.ts`: default policy values and cost rate sets with the `verified` flag and `asOf` date; the provisional set reuses `PAPER_COST_RATES` from `src/engine/costs.ts` with the evaluation slippage; policy-in-force-on-a-date resolution. Cites `Policy.capital`, `Policy.positionFraction`, `Policy.stopFraction`, `Policy.slippageBps`, `Policy.minTrades`, `Policy.maxDayLossFraction`, `Policy.maxDrawdownFraction`, `Policy.rateSetId`, `Cost rate set.verified` and `Cost rate set.asOf` (research R6, R7) — `src/engine/evaluation/policy.ts`: default policy, one provisional rate set, `policyInForce`, `isProvisional`, `costRatesFor`, `fillPrice`. Slippage is applied to the fill prices, so the cost rates carry zero slippage (no double count). Before any policy entry exists the built-in defaults apply (analysis N6)
- [X] T011 [P] Write tests in `src/engine/evaluation/__tests__/policy.test.ts`: defaults match data-model.md (20000, 0.40, 0.02, 10, 100, 0.01, 0.05), the policy in force on a date is the latest entry not later than it, an unverified rate set reports provisional (write before T010 passes) — `src/engine/evaluation/__tests__/policy.test.ts`, 10 tests
- [X] T012 [P] Create synthetic fixtures under `scripts/fixtures/evaluation/` (5-minute candles for 6 symbols and the index across a normal day, a stop-hit day, a gap-down day, a holiday with no candles, and a short last bar; headline fixtures with and without a keyword match). No real tokens, prices or account data — `scripts/fixtures/evaluation/`: normal, stop-hit, gap-down, short-session and holiday candle files, the Nifty 50 index day, and three-instrument news, all synthetic and Upstox-shaped, with a README; excluded from Prettier and from coverage
- [X] T013 [P] Write tests in `scripts/lib/evaluationStore.test.ts` (invalid stored record throws and is never treated as absent; 409 on rewrite surfaces as a clear error; list and read round-trip) then implement `scripts/lib/evaluationStore.ts` to load and save through the proxy routes with the shared time-limited fetch (`limitedFetch('proxy', 10000)`) and schema validation (typescript-javascript.md: timeouts, validate external data) — `scripts/lib/evaluationStore.ts` (load ledger, save record, save policy entry, `RecordExistsError`), tests in `evaluationStore.test.ts`
- [X] T014 [P] Write tests in `scripts/lib/evaluationData.test.ts` with a fake fetch (valid payload parsed; missing field and wrong type become a clear failure; time-limit failure; a response with extra fields is tolerated) then implement `scripts/lib/evaluationData.ts`: fetch 5-minute intraday candles, the Nifty 50 index candles and the last-24-hour news batch using `limitedFetch('upstox', 8000)` and the existing upstream schemas. Do not edit `scripts/run-screener-scan.ts` (plan R15) — `scripts/lib/evaluationData.ts` (intraday candles, news in batches of 30 with chunking, the stored Upstox token) and tests using the fixtures (15). Upstox only: a day with only a Groww token returns no token (decision recorded for analysis D1)
- [X] T015 [P] Write tests then implement `scripts/lib/evaluationLog.ts`: structured events `evaluation.ranked`, `evaluation.selected`, `evaluation.no_selection`, `evaluation.news_unavailable`, `evaluation.settled`, `evaluation.closed_day`, `evaluation.costs_recalculated` with bounded labels; a test asserts no price list, headline text or token can be logged (observability: structured logs, bounded cardinality) — `scripts/lib/evaluationLog.ts`: only whitelisted attribute names, strings kept only if identifier-like, otherwise `[redacted]`; 5 tests

**Checkpoint**: Schemas, proxy routes, store and data helpers pass their tests; nothing is scheduled yet.

---

## Phase 3: User Story 1 - A mocked trade is recorded every trading day (Priority: P1) 🎯 MVP

**Goal**: Each trading day the system ranks, selects before the open and settles after the close, storing one day record.

**Independent Test**: Run the three modes against fixtures (quickstart step 3): one ranking, one selection dated before the open, one day record with entry at the first bar, exit at the stop or the close, and `gross − costs = net`.

### Tests for User Story 1

- [X] T016 [P] [US1] Write `src/engine/evaluation/__tests__/rank.test.ts`: deterministic order, tiebreak volume z-score then symbol, ineligible symbols listed last and never selected, `basedOnDate` earlier than `date` — `src/engine/evaluation/__tests__/rank.test.ts`, 5 tests (tiebreak tested with an injected scorer)
- [X] T017 [P] [US1] Write `src/engine/evaluation/__tests__/select.test.ts`: walks ranks and skips a headline match (recording the headline and rule), no headlines → rank 1 with `newsUnavailable`, all top 10 skipped → `none: all_candidates_skipped`, no ranking → `none: no_ranking`, `generatedAt` after the open rejected — `select.test.ts`, 9 tests; the look-ahead guard is `canSelect`, used by the runner, because the proxy also refuses a late selection
- [X] T018 [P] [US1] Write `src/engine/evaluation/__tests__/settle.test.ts` for every case in `contracts/settlement-and-scorecard.md`: normal close; stop hit mid-day; gap below the stop (exit at the bar open); stop and higher price in the same bar (stop assumed); price above the 40% allocation → `no_trade: price_above_allocation`; no selection; no candles for the stock → `no_trade: data_unavailable`; no candles anywhere → `closed`; last bar earlier than 15:25 → `no_trade: unfillable_close`; quantity never exceeds `floor(capital × positionFraction / entryPrice)`; `gross − costs.total = net` on every trade (SC-003) — `settle.test.ts`, 22 tests, including the stop-through-gap, both-in-one-bar and short-session-with-stop cases
- [X] T019 [P] [US1] Write `scripts/run-evaluation.test.ts`: with fixtures and a fake store, `rank`, `select` and `settle` modes in dry-run produce records that pass the schemas; dry-run writes nothing; the existing paper keys are never read or written — `scripts/run-evaluation.test.ts`, 28 tests: all four modes against an in-memory ledger, plus dry runs against the fixtures. The test lives with the runner logic in `scripts/lib/evaluationRun.ts`
- [X] T020 [P] [US1] Write `scripts/lib/evaluationNotice.test.ts`: the pre-open "no selection" message names the date and reason, and a second message says the selection job did not finish; neither contains a token or a price list (FR-014, SC-008) — `scripts/lib/evaluationNotice.test.ts`, 8 tests

### Implementation for User Story 1

- [X] T021 [P] [US1] Implement `src/engine/evaluation/rank.ts` using `computeTechnicalScore` from `src/engine/technicals.ts`. Cites `Ranking.universe`, `Ranking.entries`, `Ranking.tiebreak`, `Ranking.basedOnDate`, `Ranking.generatedAt` (research R3) — `src/engine/evaluation/rank.ts`; an ineligible symbol is listed after every eligible one and never selected
- [X] T022 [P] [US1] Implement `src/engine/evaluation/select.ts` using the existing `newsVeto` from `src/engine/paperTrader.ts` (imported, not copied). Cites `Selection.status`, `Selection.symbol`, `Selection.rank`, `Selection.skipped`, `Selection.newsUnavailable`, `Selection.reason`, `Selection.generatedAt`, `Selection.rankRef` (research R4) — `src/engine/evaluation/select.ts`; reuses `newsVeto` from the paper trader (imported, not copied)
- [X] T023 [US1] Implement `src/engine/evaluation/settle.ts` reusing `roundTripCosts` from `src/engine/costs.ts` (research R5, R6, R7, R12). Cites `Day record.date`, `Day record.kind`, `Day record.reason`, `Day record.index`, `Day record.settledAt`, and `Trade.symbol`, `Trade.quantity` (task narrowing: whole shares only, which the schema already requires as an integer), `Trade.entryBar`, `Trade.exitBar`, `Trade.entryPriceRaw`, `Trade.entryPrice`, `Trade.exitPriceRaw`, `Trade.exitPrice`, `Trade.stopPrice`, `Trade.endedBy`, `Trade.costs` (task narrowing: its `slippage` is 0 because slippage is applied to the fill prices), `Trade.gross`, `Trade.net` (depends on T010, T018) — `src/engine/evaluation/settle.ts`; slippage is applied to the fill prices, so `Trade.costs.slippage` is 0; the index is required for a trade, so a missing index records `data_unavailable`; a stop that filled stands even if the session data is short
- [X] T024 [P] [US1] Implement `scripts/lib/evaluationNotice.ts` (builders for both messages) and send it through the same email provider call the login check uses (`limitedFetch('email', 15000)`) (depends on T020) — `scripts/lib/evaluationNotice.ts`: both messages and `sendNotice`; the recipient comes from the `REPORT_TO` variable and is not hard-coded
- [X] T025 [US1] Implement `scripts/run-evaluation.ts` with modes `rank`, `select`, `settle`, `notice` (sends the "selection did not finish" message and needs only the email key), flags `--dry-run` and `--date`, composing T013, T014, T015, T021, T022, T023, T024. `select` falls back to building a ranking from the previous day's candles when none is stored, then to `none` with the pre-open notice; `settle` records `closed` for a no-candle day; failures exit non-zero (node.md: handle errors; observability events emitted) (depends on T019) — `scripts/run-evaluation.ts` (CLI) and `scripts/lib/evaluationRun.ts` (logic, with injected I/O); modes rank, select, settle, notice, audit; `--dry-run` uses the fixtures via `evaluationDryRun.ts`. A rank over a closed day carries the latest earlier ranking forward. `eval:policy` is still to do (T040)
- [X] T026 [P] [US1] Add `.github/workflows/evaluation-rank.yml` (cron `40 10 * * 1-5`, `workflow_dispatch`, `permissions: contents: read`, `node-version-file: .nvmrc`, secrets `SCAN_SHARED_SECRET` only, timeout 10 min, `concurrency` group separate from `screener-scan`) — `.github/workflows/evaluation-rank.yml` (separate concurrency group; the optional date goes through an environment variable, never into the command line)
- [X] T027 [P] [US1] Add `.github/workflows/evaluation-select.yml` (cron `50 2 * * 1-5`, which is 08:20 IST and leaves about an hour before the open for GitHub's delays; `workflow_dispatch`, same hardening, secrets `SCAN_SHARED_SECRET` and `RESEND_API_KEY`, timeout 5 min; a final step with `if: failure()` runs `npm run eval:notice` so the owner is told even if the job fails early) — `.github/workflows/evaluation-select.yml` at 08:20 IST with a final `if: failure()` step that runs `eval:notice`; needs the repository variable `REPORT_TO`
- [X] T028 [US1] Edit `.github/workflows/daily-report.yml`: add an `npm run eval:settle` step before `report:daily`, and run the report step with `if: always()` so a settle failure never blocks the existing report (FR-015) — `.github/workflows/daily-report.yml`: `eval:settle` runs first, and the existing report step now has `if: always()`

**Checkpoint**: US1 independently valid: quickstart step 3 passes, and a manual run of the three workflows stores one ranking, one selection and one day record.

---

## Phase 4: User Story 2 - Every selection is free of hindsight and traceable (Priority: P1)

**Goal**: The record can be audited for look-ahead and altered history, and any day can be traced to its inputs.

**Independent Test**: Run the audit over stored fixtures: it passes clean data and fails a seeded selection dated after the open or a ranking built on a same-day basis.

### Tests for User Story 2

- [X] T029 [P] [US2] Write `src/engine/evaluation/__tests__/audit.test.ts`: passes valid records; flags `Selection.generatedAt` at or after the open, `Ranking.basedOnDate` not earlier than `Ranking.date`, a selection whose `Selection.rankRef` is missing, and a trade whose symbol differs from the selection's — extended: also verifies stored hashes (S1) and detects missing day records, missing selections and rankings (G1); 19 tests
- [X] T030 [P] [US2] Write `server/upstox-proxy/src/evaluationIntegrity.test.ts`: a selection or ranking with `generatedAt` after the open of its date is rejected with 400 (path `generatedAt`); a rewrite of an existing selection returns 409 (acceptance 1 and 2; FR-002) — `server/upstox-proxy/src/evaluationIntegrity.test.ts`: open-boundary to the second, basis-day rule, rewrite refused and hash still matches
- [X] T031 [P] [US2] Write `src/engine/evaluation/__tests__/dayDetail.test.ts`: the day-detail view model shows the full ranking, each input and its timestamp, any skip with headline and rule, the `newsUnavailable` flag, and the fill prices, with the cost breakdown as first reported at settlement beside the costs recomputed under the current rate set, each with its provisional label (FR-016, SC-006) — `dayDetail.test.ts`, 10 tests

### Implementation for User Story 2

- [X] T032 [US2] Implement `src/engine/evaluation/audit.ts` and the `eval:audit` mode in `scripts/run-evaluation.ts`: read-only, prints findings, exits non-zero if any (SC-002) (depends on T029) — `src/engine/evaluation/audit.ts` and `scripts/lib/evaluationAuditRun.ts`; `npm run eval:audit` exits 1 on any error finding. Not yet scheduled in a workflow
- [X] T033 [P] [US2] Implement `src/engine/evaluation/dayDetail.ts` (pure view model; shows `costsAsSettled` and `costsCurrent`) (depends on T031) — `src/engine/evaluation/dayDetail.ts` (`buildDayDetail`, `listDays`); the cost calculation was moved out of `settle.ts` into an exported `tradeCosts` so settlement and the day view compute alike
- [X] T034 [P] [US2] Implement `src/hooks/useEvaluation.ts`: reads `GET /evaluation/report` with the time-limited proxy fetch and abort on cleanup, validates the response with the schemas, treats an invalid response as unavailable (typescript-javascript.md; React hook cleanup) — `src/hooks/useEvaluation.ts`; the response schema `EvaluationReportSchema` was added to `evaluationSchemas.ts`; refresh every 5 minutes
- [X] T035 [US2] Implement `src/components/EvaluationSection.tsx` showing the list of days and a day-detail panel built from T033, accessible by keyboard, status by text, no reliance on colour (accessibility.md); mount it in `src/components/PaperTrackRecord.tsx` below the existing content without changing the existing output (depends on T033, T034) — `src/components/EvaluationSection.tsx`, mounted in `PaperTrackRecord.tsx` after the existing section; the public report holds only the latest ranking, so older days show "full ranking for the latest day only"

**Checkpoint**: US2 independently valid: audit passes on clean fixtures and fails on seeded defects; any day can be opened and traced.

---

## Phase 5: User Story 3 - A scorecard judges the record against the pass mark (Priority: P2)

**Goal**: The owner sees days, trades, results and a per-criterion verdict, and any pass-mark change is recorded.

**Independent Test**: Load the prepared 100-trade fixture and confirm every figure and verdict matches a hand calculation, including `not_yet` before the 100th trade.

### Tests for User Story 3

- [X] T036 [P] [US3] Write `src/engine/evaluation/__tests__/fixtures/trades100.ts` with hand-computed expected values (documented in comments), then `src/engine/evaluation/__tests__/scorecard.test.ts`: `not_yet` below 100 trades with the remaining count; `pass`; failed net result; failed worst day; early breach shown before 100 trades; failed peak-to-trough; failed index comparison; `closed` days excluded from every count; `no_trade` days listed separately and not counted as trades; `policyChanged` flag; index comparison arithmetic (acceptance 1 to 4) — `__tests__/fixtures/trades100.ts` (zero-cost rate set so net equals gross; figures worked out in its header comment) and `scorecard.test.ts`, 15 tests
- [X] T037 [P] [US3] Write `scripts/evaluationPolicy.test.ts`: `eval:policy` appends an entry with a reason, rejects a missing reason or an `effectiveFrom` earlier than the latest entry, never edits an existing entry (FR-011) — `scripts/evaluationPolicy.test.ts`, 7 tests
- [X] T038 [P] [US3] Write `src/engine/evaluation/__tests__/scorecardView.test.ts`: each status is expressed with text and an icon name, not only a colour value; the provisional and `policyChanged` notices are present when flagged (NFR-004) — `scorecardView.test.ts`, 6 tests

### Implementation for User Story 3

- [X] T039 [US3] Implement `src/engine/evaluation/scorecard.ts` per `contracts/settlement-and-scorecard.md`, recomputing costs from stored fills with the rate set in force. Cites `Policy.minTrades`, `Policy.maxDayLossFraction`, `Policy.maxDrawdownFraction`, `Policy.capital` and `Day record.kind` (task narrowing: `closed` days excluded from all counts) (research R13; depends on T036, T010) — `src/engine/evaluation/scorecard.ts`; costs use the rate set the latest policy entry names, capital and limits come from the entry in force on each day; an unknown rate set falls back to the stored costs, labelled provisional
- [X] T040 [US3] Add the `eval:policy` mode to `scripts/run-evaluation.ts` (append-only call to the proxy policy route, `--reason` required) (depends on T037, T007) — `scripts/lib/evaluationPolicyRun.ts` and the `policy` mode in `run-evaluation.ts`; flags `--from`, `--reason`, optional overrides, `--dry-run`
- [X] T041 [P] [US3] Implement `src/engine/evaluation/scorecardView.ts` (labels, icon names, notices) (depends on T038) — `src/engine/evaluation/scorecardView.ts`
- [X] T042 [US3] Implement `src/components/EvaluationScorecard.tsx` and add it to `EvaluationSection.tsx`: per-criterion rows, overall verdict, remaining-trades count, provisional and policy-changed notices; WCAG 2.2 AA (react.md, accessibility.md) (depends on T039, T041, T035) — `src/components/EvaluationScorecard.tsx`, shown at the top of `EvaluationSection.tsx`

**Checkpoint**: US3 independently valid: scorecard matches the hand-calculated fixture; a pass-mark change is recorded and shown.

---

## Phase 6: User Story 4 - The daily report shows the day and the progress (Priority: P3)

**Goal**: The existing end-of-day email includes the evaluation day and progress.

**Independent Test**: Run a day; the report shows the trade or the no-trade reason, the running net result and the completed-trade count.

- [X] T043 [P] [US4] Write `scripts/lib/evaluationReport.test.ts`: trade by close, trade by stop, no-trade with reason, closed day, running net result, completed-trade count out of 100, provisional label, and the fallback line when the evaluation ledger cannot be loaded (acceptance 1 and 2) — `scripts/lib/evaluationReport.test.ts`, 11 tests
- [X] T044 [US4] Implement `scripts/lib/evaluationReport.ts` (section builder using `scorecard.ts`) (depends on T043, T039) — `scripts/lib/evaluationReport.ts` (`buildEvaluationSection`, `evaluationSectionOrFallback`; output is escaped)
- [X] T045 [US4] Edit `scripts/send-daily-report.ts` to load the evaluation ledger and append the section; the existing sections and their order stay unchanged; a failure to load the ledger adds the fallback line and never stops the report (FR-013, FR-015) — `scripts/send-daily-report.ts`: the section goes after the existing notices and before the footer; the existing sections are untouched

**Checkpoint**: US4 independently valid.

---

## Phase 7: User Story 5 - Results are provisional until real costs are recorded (Priority: P3)

**Goal**: Unverified rates are labelled; recording real rates recalculates every earlier day.

**Independent Test**: Add a verified rate set; every earlier day and the scorecard update and lose the provisional label.

- [X] T046 [P] [US5] Write `src/engine/evaluation/__tests__/ratesRecalc.test.ts`: with the provisional set the scorecard is flagged provisional; after a verified set is made current, all earlier days are recomputed from stored raw fills and the flag clears; the day-detail view shows the recomputed costs beside the ones first reported; stored trade breakdowns from settlement are unchanged (acceptance 1 and 2; SC-006) — `ratesRecalc.test.ts`, 5 tests
- [X] T047 [US5] Support multiple rate sets in `src/engine/evaluation/policy.ts` and make `scorecard.ts` recompute with the set named by `Policy.rateSetId` for each day; emit `evaluation.costs_recalculated` from the report and `eval:policy` paths when the rate set changes (research R7; depends on T046, T039) — already supported by `policy.ts` and `scorecard.ts` from US3; `evaluation.costs_recalculated` is now logged from the report and from `eval:policy`. The positive `eval:policy` emit path is not tested, because only one rate set ships (the report path is tested)
- [X] T048 [US5] Add a `--rate-set <id>` option to the `eval:policy` mode in `scripts/run-evaluation.ts` so a policy entry can point at a verified rate set (rejects an unknown id); cites `Policy.rateSetId` and `Cost rate set.id` (depends on T040, T047) — done in the US3 batch (`--rate-set`, unknown id refused)

**Checkpoint**: US5 independently valid.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T049 [P] Write `server/upstox-proxy/src/evaluationIsolation.test.ts`: evaluation routes never read or write any `paper:*` key; the existing `/paper/report` and `/internal/paper/*` responses are byte-identical before and after the new routes are registered (FR-015, SC-007) — `evaluationIsolation.test.ts`, 5 tests: no `paper:*` key is read, listed or written by any evaluation route; paper keys unchanged; `/paper/report` bytes identical before and after evaluation records exist
- [X] T050 [P] Write a security test (`scripts/lib/evaluationSecrets.test.ts`) asserting no token, secret or full headline body appears in any evaluation log line, email body or public report (NFR-003; security.md: no secrets in logs) — `scripts/lib/evaluationSecrets.test.ts`, 6 tests. Task narrowed: the skip headline is stored in the selection on purpose (FR-016) and so appears in the public report; the test asserts it never reaches a log line, an email or the daily-report section
- [X] T051 [P] Create `docs/EVALUATION.md`: what the evaluation is, the rule, the pass mark, how to read the scorecard, how to change the policy, how to record your real costs (a verified rate set with `asOf`, then `eval:policy --rate-set <id> --reason ...`), the shadow run, rollback; link it from `docs/GUARDRAILS.md` and `README.md` — `docs/EVALUATION.md`, linked from `README.md` and `docs/GUARDRAILS.md`. Recording real rates needs a new entry in `RATE_SETS` in code, then `eval:policy --rate-set`
- [X] T052 [P] Update `docs/BUSINESS_USE_CASE.md` with the agreed rule, pass mark and 40% cap with 2% stop, replacing the earlier open questions — `docs/BUSINESS_USE_CASE.md`: new section 9 with the agreed rule and pass mark; the answered open questions removed
- [X] T053 Run all gates and fix findings: `npm run typecheck`, `typecheck:proxy`, `typecheck:scripts`, `npm run lint`, `npm run format:check`, `npx vitest run`, `npm run test:coverage` then `npm run coverage:changed -- --base origin/main` at least 80% (testing.md; spec 002 gates) — all green on 2026-11-29: three type checks, lint, Prettier, 450 tests in 49 files; changed-line coverage against `origin/main` is 80.1% (269 of 336), only just over the 80% bar. The uncovered lines include the CLI entry `scripts/run-evaluation.ts` and edits to older scripts
- [X] T054 Execute `quickstart.md` steps 1 to 3 (no network) and record the result in `docs/EVALUATION.md` notes — steps 1 to 3 ran clean; result recorded at the end of `docs/EVALUATION.md`
- [X] T055 Deploy the proxy outside 03:30 to 10:30 UTC (`wrangler deploy`), then check `401` without the secret, a first write, a `409` on repeat, and `GET /evaluation/report` (curl). OPEN until done by the owner: an outward-facing deploy — DONE 2026-11-29 (Sunday, 16:30 UTC): deployed version `0e128a3a-052f-4c48-b1e3-95905509ea9d`, bundle 805 KiB raw / 128 KiB gzip. Checked: ledger 401 without the secret and with `Bearer undefined`; `/evaluation/report` 200 with empty lists and `no-store`; `/paper/report` and `/health` 200; existing `/internal/token` 401. Not yet checked: the authorised ledger read (needs the secret value) and the first write and 409, which happen in the shadow run so that no stray permanent record is created
- [ ] T056 Shadow run: trigger the three workflows by hand on several trading days (quickstart step 4); confirm records, the report section and the pre-open notice; these days are excluded because the policy start date is set later. OPEN until done on GitHub — PROGRESS 2026-11-29: not started. Needs the workflows on `main` (workflow_dispatch needs the file on the default branch) and the Worker deployed first. Pull request #1 is open; repository variable `REPORT_TO` is set. Merging activates the schedules, so deploy the Worker first or the first runs will fail
- [ ] T057 Set the evaluation start: run `npm run eval:policy -- --effective-from <first counted trading day> --reason "evaluation start"`; then merge the workflows so the schedule runs (rollout step 4) — PROGRESS 2026-11-29: not started; follows T055 and T056. The start date is written once and cannot be edited

---

## Phase 9: Guardrail verification

- [X] T058 Run `/speckit.guardrails.review` and resolve blocking findings — `review.md`: 5 blockers (R1 to R5) and the missing UI tests (R6) fixed; PASS WITH WARNINGS
- [X] T059 Generate or update the QA test plan with `/speckit.guardrails.testplan` (traces every acceptance scenario and FR to tests; testing.md) — `testplan.md`: 40 test cases; all 16 acceptance scenarios have a test; live and manual cases not yet run
- [X] T060 Generate the runbook and release checklist with `/speckit.guardrails.runbook` (rollback: disable the two workflows and revert the report step, `wrangler rollback`; log events and SLIs from plan.md; the pre-open notice) (observability profile: runbook entries for alerts) — `runbook.md`; readiness: not ready to start the schedule (QA sign-off, secrets check, rollback rehearsal, deploy, shadow run, start date). Found and fixed while writing it: the scorecard counted shadow-run days (now excluded before the first policy entry), and rank or settle could write a permanent record from the wrong day or too early (now refused)
- [ ] T061 Observability follow-through: confirm the seven log events are emitted with bounded labels and no values; dashboards and alerts as code remain deferred and recorded in `docs/guardrails-exceptions.md` (observability profile: required tasks scoped per plan Complexity Tracking; OpenTelemetry deferred)
- [ ] T062 Resolve the constitution gap: run `/speckit-constitution` so `.specify/memory/constitution.md` replaces the unfilled template (still open from spec 002, task T068)
- [ ] T063 Review the worst-day headroom after the first 20 counted days (plan risk 1): decide whether to keep or change `Policy.stopFraction`, `Policy.positionFraction` or `Policy.slippageBps` through a recorded policy entry
- [ ] T064 Regression watch (SC-007): after go-live, confirm two weeks of unchanged existing scans, paper books, morning login check and daily email; record in the runbook

---

## Acceptance traceability

| Story | Scenario | Test task |
|---|---|---|
| US1 | 1 normal day, one trade, whole shares, none open | T018, T019 |
| US1 | 2 trade shows quantity, prices, costs, gross and net | T018, T019 |
| US1 | 3 price above the 40% allocation → no trade with reason | T018 |
| US1 | 4 exchange closed → nothing recorded, not counted | T018, T019 |
| US1 | 5 stop hit, or gap below the stop | T018 |
| US2 | 1 stored selection has ranking, inputs, timestamps before the open | T029, T030 |
| US2 | 2 stored selection cannot be altered | T006, T030 |
| US2 | 3 missing data → no trade, never a later pick | T017, T018 |
| US3 | 1 fewer than 100 trades → not yet, remaining shown | T036 |
| US3 | 2 100 or more trades → pass only if all criteria met | T036 |
| US3 | 3 any failed criterion → fail and named | T036 |
| US3 | 4 pass-mark change recorded and shown | T037, T038 |
| US4 | 1 report shows stock, net, running total, day count | T043 |
| US4 | 2 no-trade day shows reason and unchanged total | T043 |
| US5 | 1 provisional label until real costs recorded | T038, T046 |
| US5 | 2 recording real costs recalculates earlier days | T046 |
| FR-014 / SC-008 | pre-open notice when no selection | T020 |
| FR-015 / SC-007 | existing trader unchanged | T049 |

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → all stories.** Within Phase 2: T004 → T005 → T006/T007; T008 → T009; T011 → T010; T012 to T015 are independent of each other but T013 needs T005 and T007's routes only for integration tests.
- **US1 (P1)** first: T016 to T020 tests before T021 to T025; T025 needs T013, T014, T015, T021 to T024; workflows T026 to T028 after T025.
- **US2 (P1)** needs US1's records and T005; UI tasks T034, T035 need T007.
- **US3 (P2)** needs US1's settle output and T010; T042 needs T035.
- **US4 (P3)** needs T039 (scorecard) and T025; **US5 (P3)** needs T039.
- **Phase 8 and 9** after the desired stories. T055 to T057 are outward-facing and need the owner's go-ahead.

## Parallel Opportunities

- Phase 1: T002 ∥ T003.
- Phase 2: T004 ∥ T006 ∥ T008 ∥ T011 ∥ T012; then T009, T010, T013, T014, T015 in parallel.
- US1: T016 ∥ T017 ∥ T018 ∥ T019 ∥ T020; then T021 ∥ T022 ∥ T024; T026 ∥ T027.
- US2: T029 ∥ T030 ∥ T031; T033 ∥ T034.
- US3: T036 ∥ T037 ∥ T038; T041 in parallel with T040.
- US4, US5, and the Phase 8 documentation and test tasks (T049 to T052) can run in parallel once their dependencies exist.

```text
# Example: US1 tests together
Task: "T016 rank tests in src/engine/evaluation/__tests__/rank.test.ts"
Task: "T017 select tests in src/engine/evaluation/__tests__/select.test.ts"
Task: "T018 settle tests in src/engine/evaluation/__tests__/settle.test.ts"
Task: "T020 notice tests in scripts/lib/evaluationNotice.test.ts"
```

## Implementation Strategy

**MVP = Phase 1 + Phase 2 + US1 + US2**: the daily record exists, is immutable and can be audited. Run it as a shadow run (T055 and T056) before counting. Then US3 (the scorecard, the thing the decision needs), then US4 (email), then US5 (real costs). Ship in the order of plan.md rollout; each phase is deployable by itself and none changes the existing trader.

## Progress

- **Done (2026-11-29)**: the integrity and gap slice, built first at the owner's request (analysis findings S1 and G1): T001 to T009, T013, T029, T030, T032. Checks at that point: 280 tests in 33 files, three type checks, lint and Prettier clean, Worker bundle 804 KiB raw / 128 KiB gzip.
- **Done (second batch)**: T010, T011, T012, T014 (policy and rate sets, fixtures, data access). 305 tests in 35 files; all type checks, lint and Prettier clean.
- **Done (third batch)**: T015 to T028, the whole of User Story 1: logging, rank, select and settle logic, notices, the runner with dry run, and the three workflows. 383 tests in 41 files; all type checks, lint and Prettier clean. Dry runs against the fixtures work end to end.
- **Done (fourth batch)**: US2 complete (T031, T033, T034, T035): day-detail view model, hook and section. 394 tests in 42 files; type checks, lint and Prettier clean. Not yet seen in a browser.
- **Done (fifth batch)**: US3 complete (T036 to T042): scorecard logic and fixture, policy command, view and component. 422 tests in 45 files; type checks, lint and Prettier clean.
- **Done (sixth batch)**: US4 and US5 (T043 to T048). 439 tests in 47 files; type checks, lint and Prettier clean.
- **Done (seventh batch)**: polish T049 to T054. 450 tests in 49 files; all gates green.
- **Done (eighth batch)**: T058 review and fixes: fail-closed constant-time auth, request body cap, live regions, audit secret; component and axe test tools added. 475 tests in 54 files; all gates green.
- **Done (ninth batch)**: T059 test plan, T060 runbook. Two defects found while writing the runbook were fixed: shadow-run days were counted by the scorecard; rank and settle could store a record from the wrong day or too early. 485 tests in 54 files; all gates green.
- **Next**: T061 to T064, then the go-live steps (T055 to T057), then the go-live steps (T055 to T057), which need the owner.
    - **Analysis findings settled in the design documents (2026-11-29)**: F1 (the trade fields now have an `Trade.*` identity and exact citations), P1 (a failed select job also sends the notice), T1 (select now runs at 08:20 IST), I1 (a holiday is recorded as closed), I2 (prices are the first and last 5-minute bars, stated in the spec), I3 (day detail shows costs as first reported and as recomputed), N6 (defaults apply before any policy entry), D1 (Upstox only).
- **Still open from the analysis**: E1, E2, N1 to N5.

## Notes

- Test-first within each story: write the tests, see them fail, then implement.
- Never put real tokens, prices or account data in fixtures.
- The existing paper trader, its keys and its three-capital books must not be edited (FR-015).
- Parameter values (40%, 2%, 10 bps, 100 trades, 1%, 5%) live in the policy, not in logic, so a change is a recorded policy entry, not a code change.
- Commit with Conventional Commits and reference `specs/003-paper-trading-evaluation` in each pull request description.
