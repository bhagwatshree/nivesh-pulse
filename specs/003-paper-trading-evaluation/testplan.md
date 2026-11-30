# Test Plan: Six-Month Paper Trading Evaluation (spec 003)

**Release**: first go-live (not yet tagged) · **Environment(s)**: local and CI (automated); the real proxy, GitHub Actions and the owner's inbox (shadow run, manual) · **QA owner**: QA Lead (`owners.qa`)

**Guardrails applied**: typescript-javascript, node, react → built-in standards (no overrides); profile observability; enforcement strict. Sources read: `spec.md`, `plan.md`, `tasks.md`, `contracts/`, `review.md`.

## Scope

**In scope**: ranking, selection with the news skip, settlement (entry, stop, close, costs), the write-once record store and its audit, the scorecard and pass mark, policy changes, provisional costs and their recalculation, the day view and scorecard on screen, the daily-report section, the pre-open notices, and separation from the existing paper trader.

**Out of scope**: real orders and real money (none exist by design), replay of past days (spec), the existing paper trader's own logic, and the not-yet-handled edge cases listed under Known gaps.

**Risks** (from the plan's threat model and the review):

| Risk | Where it is tested |
| --- | --- |
| A forged or altered record, or a late selection that uses hindsight | TC-013, TC-014, TC-015, TC-030 |
| A silently missed day | TC-016, TC-021 |
| Wrong money arithmetic (a pass that is not a pass) | TC-005, TC-006, TC-007, TC-017, TC-018 |
| Secrets or headlines in logs or emails | TC-031 |
| The new feature disturbing the existing trader | TC-032 |
| Provisional costs read as real | TC-022, TC-023 |

## Traceability

Level: U = unit, I = integration (several modules, in-memory ledger or the Worker with a fake store), C = contract/schema, M = manual. "Auto" means it runs in CI through `npm run test:coverage`.

| Requirement / scenario | Test case IDs | Level | Automated? | Status |
| --- | --- | --- | --- | --- |
| US1 AS1 normal day, one trade, whole shares, none open | TC-005, TC-009 | U, I | Auto | Pass |
| US1 AS2 trade shows quantity, prices, costs, gross, net | TC-005, TC-028 | U, I | Auto (view model and rendering) | Pass |
| US1 AS3 price above allocation: no trade, reason shown | TC-006 | U | Auto | Pass |
| US1 AS4 closed day not counted; weekend has no record | TC-008, TC-017 | U, I | Auto | Pass |
| US1 AS5 stop, and gap through the stop | TC-007 | U | Auto | Pass |
| US2 AS1 selection holds ranking, inputs, times before open | TC-004, TC-013, TC-028 | U, I | Auto | Pass |
| US2 AS2 stored selection cannot be altered | TC-014, TC-015 | I | Auto | Pass |
| US2 AS3 missing data: no trade, never a later pick | TC-010, TC-006 | U, I | Auto | Pass |
| US3 AS1 under 100 trades: not yet, remaining shown | TC-017, TC-029 | U, I | Auto | Pass |
| US3 AS2 100 or more: pass only if all criteria met | TC-017 | U | Auto (hand-computed fixture) | Pass |
| US3 AS3 any failed criterion: fail, named | TC-018, TC-029 | U, I | Auto | Pass |
| US3 AS4 pass-mark change recorded with date and reason, shown | TC-019, TC-029 | U, I | Auto | Pass |
| US4 AS1 completed day in the report | TC-020 | U | Auto | Pass |
| US4 AS2 no-trade day in the report | TC-020 | U | Auto | Pass |
| US5 AS1 provisional label | TC-022, TC-029 | U, I | Auto | Pass |
| US5 AS2 recording real costs recalculates earlier days | TC-023, TC-024 | U | Auto | Pass |
| FR-001 one stock, before the open, news skip, tiebreak | TC-002, TC-003, TC-004 | U | Auto | Pass |
| FR-002 stored once, shown unchanged | TC-013, TC-014, TC-015 | U, I | Auto | Pass |
| FR-003, FR-004 fills, 40% cap, 2% stop, slippage | TC-005, TC-007 | U | Auto | Pass |
| FR-005, FR-006 costs on every trade, each item recorded | TC-005, TC-012 | U, C | Auto | Pass |
| FR-007 no-trade reasons; silent gap detected | TC-006, TC-016, TC-021 | U, I | Auto | Pass |
| FR-008 no real orders, no trading credentials | TC-033 | M (inspection) | No | Not run |
| FR-009, FR-010 scorecard and pass mark | TC-017, TC-018 | U | Auto | Pass |
| FR-011 pass mark change recorded | TC-019 | U, I | Auto | Pass |
| FR-012 provisional until real costs, recalculated, first figures kept | TC-022, TC-023, TC-024 | U | Auto | Pass |
| FR-013 daily report includes the evaluation | TC-020 | U | Auto (build); delivery is TC-036 | Pass (build); delivery not run |
| FR-014 notice before the open, including a failed job | TC-011, TC-037 | U, I, M | Auto (message and trigger); sending is manual | Pass; live not run |
| FR-015 separate book | TC-032 | I | Auto | Pass |
| FR-016 traceable to selection, prices, costs | TC-004, TC-028 | U, I | Auto | Pass |
| FR-017 records retained at least 12 months | TC-034 | M | No | Not run |
| SC-001 no silent gaps | TC-016, TC-021 | U, I | Auto (detection); outcome is a live measure | Detection pass |
| SC-002 audit: no hindsight, none altered | TC-013, TC-014, TC-015, TC-030 | U, I | Auto | Pass |
| SC-003 trades reconcile, none open after close | TC-005, TC-012 | U, C | Auto | Pass |
| SC-004 scorecard in under 10 seconds, matches hand calculation | TC-017, TC-035 | U, M | Auto (figures); timing manual | Figures pass; timing not run |
| SC-005 report delivered on 98% of days | TC-036 | M (live measure) | No | Not run |
| SC-006 recalculation after real costs | TC-023, TC-024 | U | Auto | Pass |
| SC-007 existing trader unchanged | TC-032, TC-038 | I, M | Auto (isolation); two-week watch manual | Isolation pass; watch not run |
| SC-008 owner told before the open on 98% of days | TC-011, TC-037 | U, M | Auto (trigger); rate is a live measure | Trigger pass; rate not run |
| NFR-003 security, NFR-004 accessibility, NFR-005 compatibility | TC-027, TC-030, TC-031, TC-039, TC-040 | I, M | Mixed | See below |

## Test cases

All data is synthetic: fixtures under `scripts/fixtures/evaluation/` and `src/engine/evaluation/__fixtures__/`, with canary strings for secrets. No real prices, tokens or accounts.

### TC-001 Calendar and open time
- Requirement: FR-001 (before the open), FR-007
- Steps: run `src/engine/evaluation/__tests__/calendar.test.ts`.
- Expected: weekday checks, next and previous trading weekday, due-day rule, and the 09:15 IST boundary (03:45 UTC) are exact to the second.
- Automated: yes (7 tests).

### TC-002 Ranking is deterministic
- Requirement: US1, FR-001
- Steps: run `rank.test.ts`.
- Expected: same input gives the same order; ties go to the higher volume z-score, then A to Z; the tiebreak name is stored; a symbol with too little data is ranked last with a reason and is never selectable.
- Automated: yes (5 tests).

### TC-003 News skip walks down the ranking
- Requirement: FR-001
- Steps: run `select.test.ts`.
- Expected: a stock with a keyword headline from the last 24 hours is skipped and recorded with headline and rule; the next stock is taken; an older headline does not veto; news unavailable selects rank 1 and sets the flag; all of the top 10 skipped gives `none`.
- Automated: yes (9 tests).

### TC-004 Selection holds its inputs and times
- Requirement: US2 AS1, FR-002, FR-016
- Steps: `select.test.ts`, `audit.test.ts`, `dayDetail.test.ts`.
- Expected: the selection stores the ranking reference, skips, `newsUnavailable` and `generatedAt`; the day view shows the full ranking, the selection time and each skip.
- Automated: yes.

### TC-005 Normal day settles correctly
- Requirement: US1 AS1, AS2, FR-003, FR-005, FR-006, SC-003
- Steps: `settle.test.ts` (normal-close cases).
- Expected: entry at the first bar's open plus 10 bps, exit at the close of the 15:10 bar minus 10 bps (entry and exit also recorded live by their own jobs; bars after 15:10 ignored), whole shares within 40% of ₹20,000, each cost item present, gross minus costs equals net to the paisa, costs rounded to 2 decimals.
- Automated: yes (22 tests in the file).

### TC-006 Cases that give no trade
- Requirement: US1 AS3, US2 AS3, FR-007
- Steps: `settle.test.ts`.
- Expected: price above the allocation, no selection, no or empty candles, a zero-volume first bar, a missing index and a short session without a stop each give `no_trade` with the right reason; no guessed price is ever used.
- Automated: yes.

### TC-007 Stop and gap
- Requirement: US1 AS5, FR-004
- Steps: `settle.test.ts`.
- Expected: a bar whose low reaches the stop exits at the stop; a gap below exits at that bar's open; a bar that touches both the stop and a higher price counts as stopped; a stop that filled stands even if the session data is short.
- Automated: yes.

### TC-008 Holiday and weekend
- Requirement: US1 AS4
- Steps: `settle.test.ts`, `run-evaluation.test.ts`, `calendar.test.ts`.
- Expected: no candles for the index and the stock gives a `closed` record; a weekend has no record and is not expected; rank over a closed day carries the last ranking forward.
- Automated: yes.

### TC-009 Rank, select and settle jobs end to end (no network)
- Requirement: US1 AS1, quickstart steps 1 to 3
- Steps: `run-evaluation.test.ts` (28 tests, in-memory ledger); `npm run eval:rank -- --dry-run --date 2026-12-01`, then `eval:select` and `eval:settle` with `--date 2026-12-02`.
- Expected: one ranking, one selection dated before the open, one day record; the dry run stores and sends nothing.
- Automated: yes; the dry runs were also run by hand on 2026-11-29.

### TC-010 Data fetching and bad payloads
- Requirement: US2 AS3, plan threat row "broker responses"
- Steps: `scripts/lib/evaluationData.test.ts` (15 tests).
- Expected: Upstox payloads are validated; a bad or empty payload gives no data (and therefore no trade or `newsUnavailable`), never a guess; news is fetched in chunks of 30.
- Automated: yes.

### TC-011 Pre-open notices
- Requirement: FR-014, SC-008
- Steps: `evaluationNotice.test.ts` (8 tests); `run-evaluation.test.ts` (notice mode, a late select exits 1).
- Expected: "no stock selected" and "selection did not finish" messages name the date and reason, escape any text, and carry no token, price or headline; an unknown reason shows as "unknown"; a missing key or recipient fails loudly.
- Automated: yes. Sending to a real inbox is TC-037.

### TC-012 Record schemas
- Requirement: FR-005, FR-006, SC-003
- Steps: `src/lib/evaluationSchemas.test.ts` (14 tests), `hash.test.ts` (4).
- Expected: required fields enforced, extra fields tolerated, a trade whose gross minus costs differs from net is rejected, the canonical hash ignores key order.
- Automated: yes.

### TC-013 Look-ahead refused at the write boundary
- Requirement: US2 AS1, FR-002, SC-002
- Steps: `evaluationIntegrity.test.ts`.
- Expected: a selection stamped one second before the open is accepted and one stamped at the open is refused (400, path `generatedAt`); a ranking after the open and a ranking whose basis day is not earlier are refused; nothing is stored on refusal.
- Automated: yes.

### TC-014 Write once
- Requirement: US2 AS2, FR-002
- Steps: `evaluation.test.ts` (15 tests), `evaluationIntegrity.test.ts`.
- Expected: a second write for the same kind and date returns 409 and the first record and its hash are unchanged; a policy entry must start later than the latest.
- Automated: yes.

### TC-015 Audit detects change and tampering
- Requirement: FR-002, SC-002
- Steps: `audit.test.ts` (19 tests), `scripts/lib/evaluationStore.test.ts`.
- Expected: a changed record gives `hash_mismatch`; a missing hash gives `missing_hash`; an invalid record, a wrong key date, a late stamp, a missing ranking reference and a symbol mismatch are each reported; `eval:audit` exits non-zero on any error.
- Automated: yes.

### TC-016 Gap detection
- Requirement: FR-007, SC-001
- Steps: `audit.test.ts`.
- Expected: a due weekday with no day record is `missing_day` (error); a missing selection or ranking is a warning; weekends are never expected; the due-day cut-off is 17:00 IST.
- Automated: yes. Whether the audit is run on a schedule is open (not wired into a workflow).

### TC-017 Scorecard on the 100-trade fixture
- Requirement: US3 AS1, AS2, FR-009, FR-010, SC-004
- Steps: `scorecard.test.ts` with `fixtures/trades100.ts`.
- Expected: net 1,700 (8.5%), worst day −10 (0.05%), fall 10 (0.05%), index comparison 10, all criteria met, verdict pass; 99 trades give not yet with 1 remaining; an empty ledger gives not yet.
- Automated: yes (15 tests).

### TC-018 Each way to fail
- Requirement: US3 AS3, FR-010
- Steps: `scorecard.test.ts`.
- Expected: net of zero or less, a day losing more than 1% (and exactly 1% is allowed), a fall over 5%, and an index comparison not beaten each give fail; an early breach shows before 100 trades; closed days are not counted and no-trade days are listed by reason; capital in force on each day is used.
- Automated: yes.

### TC-019 Policy changes
- Requirement: US3 AS4, FR-011
- Steps: `scripts/evaluationPolicy.test.ts` (8 tests), `scorecard.test.ts` (`policyChanged`).
- Expected: an entry needs `--from` and `--reason`; an entry not later than the latest is refused; unchanged values carry over; bad values and unknown rate sets are refused; a dry run stores nothing; the scorecard flags a change.
- Automated: yes.

### TC-020 Daily-report section
- Requirement: US4 AS1, AS2, FR-013
- Steps: `scripts/lib/evaluationReport.test.ts` (11 tests).
- Expected: trade at close, trade at stop, no-trade reason, closed day, no record yet; running net, trades out of 100, standing; provisional label; output escaped; a ledger that cannot be loaded gives one fallback line and never throws.
- Automated: yes. The report's other sections are not changed (TC-038).

### TC-021 Missing-day notice path in the jobs
- Requirement: FR-007, FR-014
- Steps: `run-evaluation.test.ts` (late select, failed job notice trigger), `.github/workflows/evaluation-select.yml` (inspection: a final `if: failure()` step runs `eval:notice`).
- Expected: a failed or late select job leads to the notice step.
- Automated: partly; the workflow wiring is checked by inspection and the shadow run (TC-037).

### TC-022 Provisional labels
- Requirement: US5 AS1, FR-012
- Steps: `ratesRecalc.test.ts`, `scorecardView.test.ts`, `evaluationReport.test.ts`.
- Expected: results under the shipped rate set are labelled provisional on the scorecard, the day detail and the report; an unknown rate set also counts as provisional.
- Automated: yes.

### TC-023 Recalculation after real rates
- Requirement: US5 AS2, FR-012, SC-006
- Steps: `ratesRecalc.test.ts` (5 tests), `scorecard.test.ts`.
- Expected: with a verified rate set named by the latest policy entry, every earlier day is recomputed from its stored fills, the label clears, and the stored settlement figures are unchanged.
- Automated: yes.

### TC-024 First-reported costs stay visible
- Requirement: FR-012, FR-016, SC-006
- Steps: `dayDetail.test.ts`, `EvaluationSection.test.tsx`.
- Expected: each trade day shows the costs as first reported beside the costs recomputed now, each labelled; a difference is pointed out.
- Automated: yes.

### TC-025 Data hook
- Requirement: NFR-003, outbound-call policy
- Steps: `src/hooks/__tests__/useEvaluation.test.tsx` (5 tests).
- Expected: a valid report loads; a wrong shape, an HTTP error and a network error are shown as unavailable; no configured service makes no request; the request is aborted on unmount.
- Automated: yes.

### TC-026 Request limits and access
- Requirement: NFR-003, security.md
- Steps: `server/upstox-proxy/src/auth.test.ts` (4), `evaluationIntegrity.test.ts` (unset secret, 413 over 256 KB).
- Expected: an unset or empty secret denies everything including `Bearer undefined`; a wrong secret gives 401; an oversized body gives 413 and stores nothing.
- Automated: yes.

### TC-027 Screen: loading, error, empty
- Requirement: NFR-004
- Steps: `EvaluationSection.test.tsx`.
- Expected: loading is announced as a status, an error as an alert, and an empty ledger says so.
- Automated: yes.

### TC-028 Screen: day list and detail
- Requirement: US1 AS2, US2 AS1, FR-016
- Steps: `EvaluationSection.test.tsx` (7 tests).
- Expected: days newest first with the status in words; a day opens by keyboard; detail shows selection, skip with headline and rule, ranking, fills and both cost tables; a closed day has no trade block.
- Automated: yes.

### TC-029 Screen: scorecard
- Requirement: US3, US5, NFR-004
- Steps: `EvaluationScorecard.test.tsx` (5 tests), `scorecardView.test.ts` (6).
- Expected: every status is a word plus an icon name (all different); icons are decorative; remaining trades are shown; the provisional and pass-mark-changed notices appear when they apply.
- Automated: yes.

### TC-030 Tamper and hindsight (end to end)
- Requirement: SC-002, plan threat model
- Steps: seed a ledger with a changed record and a late-stamped selection; run `eval:audit`.
- Expected: exit code 1 and the findings by code and date only.
- Automated: yes (`audit.test.ts`, `run-evaluation.test.ts` audit mode). Against the real store: manual, in the shadow run.

### TC-031 No secrets or headlines in logs and emails
- Requirement: NFR-003, observability profile (no PII in telemetry)
- Steps: `evaluationSecrets.test.ts` (6), `evaluationLog.test.ts` (5).
- Expected: canary token, secret and headline text never reach a log line, a notice, the report section or an error message; the logger redacts non-identifier strings and drops unknown attribute names. The skip headline is stored in the selection on purpose and so appears in the public report.
- Automated: yes.

### TC-032 Separate from the paper trader
- Requirement: FR-015, SC-007, NFR-005
- Steps: `evaluationIsolation.test.ts` (5 tests).
- Expected: no evaluation route reads, lists or writes a `paper:*` key; paper keys are unchanged; `/paper/report` returns identical bytes before and after evaluation records exist; evaluation data lives only under `eval:*`.
- Automated: yes.

### TC-033 No real-order capability
- Requirement: FR-008
- Steps: inspect `src/engine/evaluation/`, `scripts/lib/evaluation*`, `server/upstox-proxy/src/evaluation.ts` and the two new workflows for any order, trade or funds API call.
- Expected: none; the only broker calls are candle, news and token reads.
- Automated: no (inspection). A grep guard test would make this repeatable; proposed in the gaps.

### TC-034 Retention
- Requirement: FR-017
- Steps: confirm the evaluation writes have no expiry (no `expirationTtl` on `eval:*` keys) and that the Cloudflare KV namespace has no lifecycle rule.
- Expected: records are kept until deleted by the owner.
- Automated: no.

### TC-035 Scorecard speed
- Requirement: SC-004, NFR-001
- Steps: in the production build, open the Track record screen on a typical connection with about 100 days recorded; time from opening to the scorecard.
- Expected: under 3 seconds (NFR-001) and well under the owner's 10 seconds (SC-004). Check the request count to the proxy (the report makes about two KV reads per evaluated day).
- Automated: no.

### TC-036 Daily report delivery
- Requirement: FR-013, SC-005
- Steps: shadow run: trigger `daily-report` on several trading days; open the email.
- Expected: the evaluation section appears below the existing sections; the report is delivered even if the settle step fails (`if: always()`).
- Automated: no.

### TC-037 Live pre-open notice
- Requirement: FR-014, SC-008
- Steps: shadow run: remove the stored session or ranking and run `evaluation-select`; separately, make the select step fail with a wrong secret.
- Expected: an email before 09:15 IST in both cases; with only the session missing, a selection with `newsUnavailable`.
- Automated: no.

### TC-038 Existing behaviour unchanged after go-live
- Requirement: SC-007
- Steps: for two weeks after go-live, confirm the scans, paper books, morning login check and daily email are unchanged.
- Expected: no difference attributable to this feature; record the result in the runbook (T064).
- Automated: no.

### TC-039 Accessibility (screen content)
- Requirement: NFR-004, accessibility.md
- Steps: axe-core in `EvaluationSection.test.tsx` and `EvaluationScorecard.test.tsx`; then manual: keyboard only, a screen reader (NVDA or VoiceOver) on the day list, the detail and the scorecard; text zoom to 200%; contrast of the note colour.
- Expected: no serious or critical axe issue (automated, passing); the manual pass finds the verdict, each criterion status and each notice readable and operable.
- Automated: partly. jsdom cannot check colour contrast, layout or zoom, so those are manual.

### TC-040 Compatibility
- Requirement: NFR-005
- Steps: see the matrix.
- Expected: the existing screens, paper records and daily report keep working.
- Automated: partly.

## Non-functional tests

| NFR | Method/tool | Target | Result |
| --- | --- | --- | --- |
| NFR-001 selection ready before 09:15 | Workflow time (08:20 IST) and the look-ahead refusal at the write (TC-013); shadow-run timing | Selection stored before 09:15 | Refusal tested; timing not run |
| NFR-001 result within 30 minutes of the close | Workflow time (settle about 15:47 IST) in the shadow run | Within 30 minutes | Not run |
| NFR-001 scorecard under 3 s | TC-035 | Under 3 seconds | Not run |
| NFR-002 98% complete records | Audit on the live ledger (`eval:audit`) | At least 98% of trading days | Live measure, after go-live |
| NFR-003 no secrets in records, logs, reports | TC-031 | None | Pass |
| NFR-003 read-only public view, writes need the secret | TC-014, TC-026, TC-032 | 401 without the secret; 409 on rewrite | Pass |
| NFR-004 WCAG 2.2 AA | TC-039 | No serious axe issue; manual pass | axe pass; manual not run |
| NFR-005 existing features keep working | TC-032, TC-038 | No change | Isolation pass; watch not run |
| NFR-006 observability events | `evaluationLog.test.ts` and each run's tests; job logs in the shadow run | The seven events, bounded labels, no values | Pass; shadow run not run |
| Worker bundle size | `wrangler deploy --dry-run` | Within Cloudflare limits (about 800 KiB raw, 128 KiB gzip at last check) | Re-check before deploy |

## Security and privacy tests

| Check | Source | Test | Status |
| --- | --- | --- | --- |
| Unauthenticated write refused (401) | security.md, plan threat row 1 | TC-026, `evaluation.test.ts` | Pass |
| Unset Worker secret fails closed | review R1 | TC-026 | Pass |
| Oversized body refused (413) | api-design.md, review R3 | TC-026 | Pass |
| Forged or edited record, hindsight selection | plan threat rows 1 and 2 | TC-013 to TC-015, TC-030 | Pass (against a fake store); live manual |
| Record rewritten with its hash by someone with store access | plan threat row 2 (stated limit) | Not testable in code | Accepted limit, in `docs/EVALUATION.md` |
| Token, secret or headline in logs, emails, errors | NFR-003 | TC-031 | Pass |
| HTML injection into the report or notices | security.md output encoding | TC-011, TC-020 | Pass |
| Workflow input injected into a command | security.md | Inspection: the optional date goes through an environment variable in both workflows | Pass (inspection) |
| Dependency vulnerabilities (high) in production dependencies | quality bar | `npm audit --omit=dev --audit-level=high` in CI | Pass (0), 2026-11-29 |
| Secret scan and static analysis | security.md | gitleaks and CodeQL in `security.yml` on a pull request | Not run until a PR |
| Personal data | pii-gdpr profile (off) | No personal data is stored by this feature | N/A |

## Compatibility matrix

| Area | Versions | Status |
| --- | --- | --- |
| Browsers (the app is a PWA) | Current Chrome, Edge, Firefox on desktop; Chrome on Android; Safari on iOS | Not run: needs a manual pass on the Track record screen |
| Screen readers | NVDA with Firefox or Chrome; VoiceOver with Safari | Not run |
| Node (scripts, tests) | 24 (`.nvmrc`) | Pass locally and in the CI config |
| Worker runtime | Cloudflare Workers (existing deployment) | Not run: needs the deploy (T055) |
| GitHub Actions | `ubuntu-latest` | Not run: needs the shadow run (T056) |

## Accessibility tests

| Test | Method | Status |
| --- | --- | --- |
| No serious or critical axe violation on the section and scorecard | axe-core in jsdom (a sanity test proves it detects a real violation) | Pass |
| Status expressed in text and an icon, not colour alone | `scorecardView.test.ts`, `EvaluationScorecard.test.tsx` | Pass |
| Loading and error announced | `EvaluationSection.test.tsx` | Pass |
| Operable by keyboard with a visible focus outline | Day selection by keyboard is tested; the outline is in the style sheet | Partly; visual check manual |
| Colour contrast (4.5:1) | Manual (note colour about 5.9:1 by calculation) | Not run |
| Text scaling and reflow at 200% and 320 px | Manual | Not run |
| Screen reader pass | Manual | Not run |

## Known gaps (tests that would help, and behaviour not built)

1. **Edge cases not handled in code (analysis finding E1)**: corporate actions on the day, a shortened session flag, a halted stock at entry or at close beyond the data checks, and reporting results before and after a capital change. These spec edge cases have no test because the behaviour is not built. Decide whether they are in scope for the first release.
2. **CLI entry** `scripts/run-evaluation.ts` has no test (its modes are tested through the run functions it calls).
3. **No grep guard for FR-008** (no order APIs). Proposed: a test that fails if an order-placing URL or method appears in the evaluation code.
4. **The audit is not scheduled** in a workflow, so a gap would be found only when someone runs it (FR-007's "detect and report" is by the command).
5. **Public report holds only the latest ranking**, so older days show no full ranking on screen.
6. **Select fallback**: the intraday endpoint's behaviour before the open is unverified (used only when no evening ranking exists).
7. **No test for the workflows themselves** (cron times, `if: always()`, the failure step); these are checked by inspection and the shadow run.

## Entry and exit criteria

**Entry (to start the shadow run)**: all automated tests, type checks, lint and format pass; changed-line coverage at least 80%; the guardrails review has no blocking finding; the proxy deploy is done outside 03:30 to 10:30 UTC; `REPORT_TO`, `SCAN_SHARED_SECRET` and `RESEND_API_KEY` are set.

**Exit (to set the start date and count days)**: TC-009 to TC-011, TC-036 and TC-037 pass in the shadow run on at least three trading days; `eval:audit` exits 0 on the shadow-run ledger; manual accessibility and browser checks pass or have a dated remediation plan; the runbook exists; the owner signs off.

## Results and defects

| Run date | Build | Passed | Failed | Blocked | Defects |
| --- | --- | --- | --- | --- | --- |
| 2026-11-29 | commit `9260710` plus the runbook-time fixes (uncommitted), local, Node 24 | 485 automated tests in 54 files (all pass); type checks, lint and format clean; changed-line coverage 89.6% against `origin/main` | 0 | Manual and live cases TC-033 to TC-038 and TC-040, and the manual part of TC-039 | Two found and fixed in review (fail-open secret check, undefined secret sent by `eval:audit --dry-run`); two more found while writing the runbook and fixed (shadow-run days counted by the scorecard; rank and settle accepting a wrong day or an early run). New tests: TC-017/018 clock cases, TC-009 write-once safety cases |

## QA sign-off

Gate mode: block (`gates.qa`) · Approver: QA Lead · Date: · Decision: pending (the live and manual cases have not been run)
