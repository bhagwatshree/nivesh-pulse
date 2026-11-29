# Guardrails Review: Six-Month Paper Trading Evaluation (spec 003)

**Date**: 2026-11-29 · **Base**: `836c078` (commit `9df27c9` is the change set: 99 files, +11,430 / −164) · **Enforcement**: strict

## Guardrails Applied

- Languages: typescript-javascript, node, react → built-in default standards (no project or company overrides exist).
- Cross-cutting: security, testing, api-design, accessibility, source-control-and-review.
- Profiles: observability (on). `pii-gdpr` and `identity` are off; the feature stores no personal data and adds no user sign-in, so they stay off.
- Not checked: whether CI is green on GitHub (nothing is pushed yet); the screen was not opened in a browser.

## Tool results

| Tool                         | Command                                      | Result                                                                                             |
| ---------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Type check (app)             | `npm run typecheck`                          | Pass                                                                                               |
| Type check (proxy)           | `npm run typecheck:proxy`                    | Pass                                                                                               |
| Type check (scripts)         | `npm run typecheck:scripts`                  | Pass                                                                                               |
| Lint (ESLint, a11y, hooks)   | `npm run lint`                               | Pass                                                                                               |
| Format                       | `npm run format:check`                       | Pass                                                                                               |
| Tests with coverage          | `npm run test:coverage`                      | Pass: 450 tests, 49 files                                                                          |
| Changed-code coverage        | `npm run coverage:changed -- --base origin/main` | 80.1% (269/336), bar 80%: passes by a thin margin                                              |
| Dependency audit (CI gate)   | `npm audit --omit=dev --audit-level=high` (app and proxy) | 0 vulnerabilities                                                                     |
| Dependency audit (dev, info) | `npm audit`                                  | 17 (2 high), dev-only; CI reports but does not block. No new dependency was added by this change   |
| Secret scan (local)          | grep of the diff for key, token and address patterns | No match. gitleaks and CodeQL run in `security.yml` on a PR; not run locally (gitleaks not installed) |
| Component and a11y tests     | none available                               | No Testing Library, jsdom or axe in the repo: see M1                                               |

Per-file line coverage of the feature: all engine, proxy and script modules are 97–100%; `scripts/run-evaluation.ts` (the CLI entry) is 0%. The three new UI files (`EvaluationSection`, `EvaluationScorecard`, `useEvaluation`) are not measured at all, because components and hooks are outside the coverage scope.

## Findings

| ID | Severity | Rule (file → rule) | Location | Finding | Fix |
| -- | -------- | ------------------ | -------- | ------- | --- |
| R1 | BLOCKER | security.md → "MUST fail closed" | `server/upstox-proxy/src/evaluation.ts:50-52` | `isAuthorized` compares the header to `` `Bearer ${env.SCAN_SHARED_SECRET}` ``. If the Worker secret is ever unset, that string is `Bearer undefined`, and any caller sending it can write records. The compare is also not constant time. The same code exists in `index.ts:158-161` (not part of this change). | Refuse when the secret is empty or missing; compare in constant time. Apply to both places. Add a test with the secret unset. |
| R2 | BLOCKER | api-design.md → "MUST return errors as `application/problem+json`" | `evaluation.ts` (`json({ error: … })`, `invalid()`) | Errors use the proxy's existing `{ error: code }` shape, not Problem Details. No exception is recorded in `docs/guardrails-exceptions.md`. | Either switch the evaluation routes to Problem Details, or record an exception that the whole proxy uses `{ error }` and plan a joint change. The exception is the smaller fix. |
| R3 | BLOCKER | api-design.md → "MUST rate-limit and set request size limits", "MUST paginate list endpoints" | `evaluation.ts` POST routes; `GET /evaluation/report`; `GET /internal/evaluation/ledger` | No request body cap on the writes. The public report and the ledger return everything unpaginated (bounded by about 130 trading days in six months, but not enforced) and are not rate-limited. | Cap write bodies (for example 256 KB; a ranking is about 10 KB). Record an exception for the report and ledger: bounded size by design, edge protection by Cloudflare, per-request KV reads noted in the contract. |
| R4 | BLOCKER | react.md / accessibility.md → "MUST announce async status changes" | `src/components/EvaluationSection.tsx` (loading and error paragraphs) | "Loading…" and "The evaluation is unavailable: …" are plain `<p>` elements, so a screen reader is not told when they appear. | Give the loading message `role="status"` and the error `role="alert"`. |
| R5 | BLOCKER | typescript-javascript.md → "MUST NOT use non-null assertions at trust boundaries" | `scripts/run-evaluation.ts:54` (`secret!`) | `eval:audit --dry-run` skips the secret check, then passes `undefined` to `loadLedger`, which sends `Bearer undefined` to the real proxy. This is a real bug as well as a rule breach, and it combines with R1. | Require the secret for `audit` whatever the flags, and drop the `!`. |
| R6 | MAJOR | testing.md → traceability of every acceptance scenario; accessibility.md → "MUST run automated checks" | `EvaluationSection.tsx`, `EvaluationScorecard.tsx`, `useEvaluation.ts` | No tests render the screen, the scorecard or the hook (invalid response treated as unavailable, list keyboard use, status in text). The logic behind them is fully tested, and the coverage gate cannot see these files. Testing Library, jsdom and axe are not installed, so this cannot be fixed without adding tooling. | Agree to add `@testing-library/react`, `jsdom` and `vitest-axe` (or `axe-core`), then write the component and hook tests. This is also the missing axe check from spec 002. |
| R7 | MINOR | testing.md → coverage is a floor; plan.md quality bar | whole change | Changed-line coverage is 80.1%, only 0.1 above the bar; the CLI entry `scripts/run-evaluation.ts` is 0% (36 lines). | Move the CLI's mode dispatch into a tested function, or accept it with a note. |
| R8 | MINOR | react.md → "SHOULD use a server-state library for remote data" | `src/hooks/useEvaluation.ts` | Hand-written effect plus state, the same pattern as the existing `usePaperReport`. | Accept for consistency, or move both to one data library later. |
| R9 | MINOR | accessibility.md / react.md → readable text and resizing | `src/styles.css` `.eval-*` (10 to 10.5px text) | The new section follows the app's existing small type (7.5 to 9.5px elsewhere). Contrast is fine (about 5.9:1 for the note colour), but the size is small. | Raise to at least 12px for the new section, or take it up app-wide. |
| R10 | INFO | observability profile → OTel, dashboards and alerts as code | whole change | Deferred on purpose and recorded (`docs/guardrails-exceptions.md`, plan Complexity Tracking). Structured log events with bounded labels are emitted, and a test shows no secret or headline reaches them. The runbook entries (T060) are not written yet. | Write the runbook with `/speckit-guardrails-runbook`. |
| R11 | INFO | security.md → SBOM, licence review | whole change | Recorded as out of scope for spec 002; no new dependencies were added here. | None now. |
| R12 | INFO | security.md → "no personal data in code" | `scripts/send-daily-report.ts:27` (existing line) | The report's default recipient is the owner's email address, hard-coded. Not part of this change; the new notices use the `REPORT_TO` variable only. | Remove the default in a later change. |
| R13 | INFO | plan Observability Design | `evaluation.ts:124,147` | The proxy logs an `evaluation.stored` event that is not among the seven listed in the plan. It carries only the record kind. | Add it to the plan's event list. |

Checked and found fine: no `any`, `@ts-ignore` or `eslint-disable` in the feature code; every external input is validated with zod (proxy bodies, KV reads, upstream responses, the public report in the hook); every outbound call has a timeout; no floating promises; workflow dates go through environment variables, not into commands; the email body is escaped; records are write-once with hashes; evaluation code never touches a `paper:*` key (tested); the threat model is in the plan and each row has a test.

## Acceptance scenario coverage

| Scenario | Test(s) | Status |
| -------- | ------- | ------ |
| US1.1 normal day, whole shares, none open | `settle.test.ts`, `run-evaluation.test.ts` | Covered |
| US1.2 trade shows quantity, prices, costs, gross, net | `settle.test.ts`, `dayDetail.test.ts` (view model); screen not rendered in a test | Partial (R6) |
| US1.3 price above allocation | `settle.test.ts` | Covered |
| US1.4 closed day not counted; weekend no record | `settle.test.ts`, `scorecard.test.ts`, `audit.test.ts`, `calendar.test.ts` | Covered |
| US1.5 stop, and gap through the stop | `settle.test.ts` | Covered |
| US2.1 selection has ranking, inputs, times before the open | `audit.test.ts`, `evaluationIntegrity.test.ts`, `dayDetail.test.ts`; screen not rendered | Partial (R6) |
| US2.2 stored selection cannot be altered | `evaluation.test.ts` (409), `evaluationIntegrity.test.ts` | Covered |
| US2.3 missing data: no trade, never a later pick | `select.test.ts`, `settle.test.ts`, `run-evaluation.test.ts` | Covered |
| US3.1 fewer than 100: not yet, remaining shown | `scorecard.test.ts`, `scorecardView.test.ts` | Covered |
| US3.2 100 or more: pass only if all criteria met | `scorecard.test.ts` (hand-computed fixture) | Covered |
| US3.3 any failed criterion: fail, names it | `scorecard.test.ts`, `scorecardView.test.ts` | Covered (view model) |
| US3.4 pass-mark change recorded with date and reason, shown | `evaluationPolicy.test.ts`, `scorecard.test.ts`, `scorecardView.test.ts` | Covered |
| US4.1 completed day: stock, net, running total, day count | `evaluationReport.test.ts` | Covered |
| US4.2 no-trade day: reason and unchanged total | `evaluationReport.test.ts` | Covered |
| US5.1 provisional label until real costs recorded | `ratesRecalc.test.ts`, `scorecardView.test.ts`, `evaluationReport.test.ts` | Covered |
| US5.2 recorded costs recalculate every earlier day | `ratesRecalc.test.ts`, `dayDetail.test.ts` | Covered |
| FR-015 / SC-007 separate from the paper trader | `evaluationIsolation.test.ts` | Covered (two weeks of unchanged live behaviour is T064, after go-live) |
| NFR-003 no secrets or headlines in logs and emails | `evaluationSecrets.test.ts`, `evaluationLog.test.ts`, `evaluationNotice.test.ts` | Covered |

## Re-check after fixes (2026-11-29)

| ID | Status | What changed |
| -- | ------ | ------------ |
| R1 | Fixed | New `server/upstox-proxy/src/auth.ts`: an unset or empty secret denies everything, and the comparison does not stop at the first difference. Used by the evaluation routes and by the older internal routes in `index.ts`. Tests: `auth.test.ts` (4) and a route test with the secret unset sending `Bearer undefined`. |
| R2 | Exception recorded | `docs/guardrails-exceptions.md`: the whole Worker uses the `{ error }` shape; the evaluation routes follow it. Expires 2027-02-27. |
| R3 | Fixed and exception recorded | Write bodies are capped at 256 KB (413, checked by header and by real length; two tests). Pagination and rate limit for the public report and the ledger are recorded as an exception with the bound and the condition for paging. |
| R4 | Fixed | Loading has `role="status"`, the error has `role="alert"`; tested. |
| R5 | Fixed | `eval:audit` always needs the secret, whatever the flags; the `!` is gone. The CLI entry itself is still untested (R7). |
| R6 | Fixed | Added dev tools `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` and `axe-core` (no change to production dependencies). 18 new UI tests cover the hook (valid, wrong shape, HTTP error, network error, no service configured, abort on unmount), the section (loading, error, empty, list, keyboard open, detail, closed day) and the scorecard (words, decorative icons, notices); axe finds no serious or critical issue in the section or the scorecard, and a sanity test shows the helper does report a real violation. The new UI files are now inside the coverage scope. |
| R7 | Improved, open | Changed-line coverage against `origin/main` is now 89.5% (1,026 of 1,147). The CLI entry `scripts/run-evaluation.ts` is still untested. |
| R8, R9 | Open (minor) | Unchanged on purpose. |
| R10 to R13 | Open (info) | Unchanged; the runbook is the next step. |

Tools after the fixes: three type checks, ESLint and Prettier pass; 475 tests in 54 files pass; production audit 0 vulnerabilities in the app and the proxy. axe's colour-contrast rule cannot run in jsdom, so contrast stays a manual check (the note colour is about 5.9:1).

## Verdict

**PASS WITH WARNINGS (blocking findings: 0)** after the fixes. Remaining: R7 (CLI entry untested), R8 and R9 (minor), and the informational items. Not yet verified: CI on GitHub, the screen in a real browser, and a manual screen-reader pass.
