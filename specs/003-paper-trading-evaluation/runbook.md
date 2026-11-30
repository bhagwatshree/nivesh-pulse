# Runbook: Six-Month Paper Trading Evaluation (spec 003)

Written for: the owner, who is also the only operator and the on-call person. Plain steps, no assumed knowledge of the code.

**Guardrails applied**: typescript-javascript, node, react → built-in standards; profile observability; enforcement strict. Sources: `plan.md` (Rollout & Rollback, Observability Design), `testplan.md`, `review.md`.

## Overview

**What it does.** Every trading day it ranks the Nifty 50 after the close, picks one stock before the open (skipping a stock with a negative headline), simulates buying at 09:15 and selling at the close or a 2% stop, and records the result in a write-once ledger. A scorecard on the Track record screen judges the record against the pass mark. It never places real orders.

**Owner and on-call**: the owner (`owners.ops`: SRE / DevOps role, held by the same person). Decisions on rollback and on policy changes are the owner's.

**Daily schedule** (all on weekdays; GitHub may start a run a few minutes late):

| Job | Time IST | Cron (UTC) | Workflow | Writes |
| --- | --- | --- | --- | --- |
| Select the day's stock | 08:20 | `50 2 * * 1-5` | `evaluation-select.yml` | `eval:selection:<date>` |
| Morning login check (existing) | 09:27 | `57 3 * * 1-5` | `token-check.yml` | none |
| Settle the day, then send the report | about 15:47 | `17 10 * * 1-5` | `daily-report.yml` (`eval:settle` first) | `eval:trade:<date>` |
| Rank for the next trading day | 16:10 | `40 10 * * 1-5` | `evaluation-rank.yml` | `eval:rank:<next date>` |

**Dependencies.** Upstream: Upstox (the owner's daily session token, candles, news), GitHub Actions. Own: the Cloudflare Worker `nivesh-pulse-upstox-proxy` with its KV namespace `NIVESH_KV` (keys `eval:*`), the front end on GitHub Pages. Downstream: the Resend email service, the Track record screen.

**Data classification.** Simulated trades and public market data only. No personal data. Secrets: `SCAN_SHARED_SECRET` (Worker secret and GitHub secret, the same value), `RESEND_API_KEY` (GitHub secret), the Upstox session token (kept by the existing Worker, never copied into evaluation records or logs).

**Daily care.** Log in to Upstox in the app **every trading day before 08:20 IST**. Without it the selection runs without the news check, and a settle at about 15:47 may find no token and record "data unavailable" (see Common failures).

## Deploy

Order matters: the Worker first, then settings, then the workflows, then the start date.

1. **Check the secret is set on the Worker.** Since the review fix, an unset `SCAN_SHARED_SECRET` makes every internal route answer 401, including the existing scan. In `server/upstox-proxy`: `npx wrangler secret list` should show it. If not, `npx wrangler secret put SCAN_SHARED_SECRET` (use the same value as the GitHub secret).
2. **Deploy the Worker outside 03:30 to 10:30 UTC** (09:00 to 16:00 IST, the scan window): in `server/upstox-proxy` run `npm ci`, then `npm run deploy`. Take the bundle size from the output (about 800 KiB raw, 128 KiB gzip at last check).
3. **Verify the deploy** (no records are written, because records cannot be deleted):
   - `curl -i <proxy>/internal/evaluation/ledger` → `401`.
   - `curl -i -H "Authorization: Bearer <secret>" <proxy>/internal/evaluation/ledger` → `200` with empty lists on a first deploy.
   - `curl -i <proxy>/evaluation/report` → `200` with empty lists.
   - `curl -i <proxy>/paper/report` → `200`, as before.
4. **Set GitHub settings**: repository variable `REPORT_TO` (who gets the notices; there is no default); secrets `SCAN_SHARED_SECRET` and `RESEND_API_KEY` (already used by the report).
5. **Merge to `main`.** Schedules run only from the default branch. The front end deploys by itself from `main` (`deploy.yml`, which runs lint and tests first).
6. **Shadow run** (start the following trading day): trigger each workflow by hand with the rules in "Running a job by hand" below, for at least three trading days. Check, each day: the rank record exists, the selection is dated before 09:15 IST, the day record exists after the report, the report email has the evaluation section, and `npm run eval:audit` exits 0 (run locally with `SCAN_SHARED_SECRET` set). The write-once check happens here: re-running `evaluation-rank` for the same day must say the record already exists and change nothing.
7. **Set the start date** (this is what starts the count): `npm run eval:policy -- --from <first trading day to count> --reason "evaluation start"`. Choose a day whose ranking already exists or will be made the evening before. Records before this date are the shadow run and are not counted; the scorecard says how many were left out.
8. **Confirm**: on the start day, the notice email arrives only if something went wrong; at the end of the day the report shows the day.

### Running a job by hand (the one rule: records are written once and cannot be fixed)

| Job | Run it | Do not |
| --- | --- | --- |
| Rank | Manually after 15:30 IST on the day whose data is used; leave the date empty (it must be today) | Run before 15:30, or for an earlier day: it refuses |
| Select | Manually before 09:15 IST on the trading day | After 09:15: it refuses, records nothing and sends the late notice |
| Entry | Manually from 09:20 IST on the same day (`eval:entry`); it is written once | Before 09:20 or for another day: it refuses. Nothing is stored when there is no selection or no price |
| Exit | Manually from 15:15 IST on the same day (`eval:exit`); it is written once | Before 15:15 or for another day: it refuses. If it was missed, settlement works it out from the candles and marks it "settled later" |
| Settle | Part of the daily report run; manual only after 15:30 IST (`eval:settle`) | Before 15:30: it refuses. For an earlier day it reads no prices and records "data unavailable" |
| Policy | `eval:policy` with `--from` later than the latest entry | Edit or delete an entry: there is no way to |

## Rollback / forward-fix

**Time to execute**: about 10 minutes. **Who decides**: the owner.

Choose by symptom:

1. **Stop new records but keep the old ones** (a bad rule, wrong data): in GitHub Actions, disable `evaluation-rank` and `evaluation-select`; remove the `eval:settle` step from `daily-report.yml` (otherwise it keeps writing "no selection" days) in a pull request. The ledger is untouched and simply stops growing. The existing report and trader keep working: the report step runs even if the evaluation step fails.
2. **A Worker problem**: `npx wrangler rollback` in `server/upstox-proxy` restores the previous version. The evaluation routes are additive, so the existing scan and report routes work as before. Stored records are not touched.
3. **A screen or scorecard problem**: revert the pull request; GitHub Pages redeploys from `main`. The scorecard is computed from stored records every time, so a **fix is a deploy only; no data changes**.
4. **A wrong policy value**: add a new later entry with a reason; never edit.
5. **Restart the evaluation from scratch**: records cannot be deleted from the app. Set a new, later start date with `eval:policy` (the earlier days then count as shadow). Removing keys by hand with `wrangler kv key delete` is possible but breaks the audit's history, so do it only on purpose, and delete a record's `eval:hash:` key with it.

**Data caveats**: no migration; the stored shape is versioned by tolerant schemas (unknown fields are ignored), so a rollback never makes a stored record unreadable.

## Feature flags

None. The switches are: the two workflows (enabled or disabled), the `eval:settle` step in the report workflow, and the policy start date (the clock).

| Flag | Default | Owner | Removal date |
| --- | --- | --- | --- |
| (none) | n/a | n/a | n/a |

## SLOs and alerts

Alerts and dashboards as code are deferred (recorded in `docs/guardrails-exceptions.md`; no telemetry backend). What exists instead is email and job status:

| Signal | Condition | Severity | Meaning | First response |
| --- | --- | --- | --- | --- |
| Email "selection did not finish" | The select job failed (final `if: failure()` step) | High, before 09:15 IST | No selection for today: no trade | Open the failed run in Actions. If it is before 09:15 IST, fix the cause and run `evaluation-select` by hand. After 09:15 the day stays without a trade |
| Email "no stock selected" | Selection ended as none (`no_ranking`, `all_candidates_skipped`, `data_unavailable`, `late_run`) | Medium | A recorded no-trade day | Read the reason in the email. `no_ranking`: check yesterday's `evaluation-rank` run. `late_run`: GitHub started the job after 09:15; nothing to fix for today |
| GitHub email "run failed" for any workflow | A scheduled run failed | Medium | A job did not complete | Open the run; see Common failures |
| Report email has the line "The six-month evaluation could not be loaded today" | The ledger could not be read when the report was built | Medium | Report sent without the evaluation section | Check the Worker (`/evaluation/report`), then the secret |
| `npm run eval:audit` exits 1 | A hash mismatch, a missing day record, or another error finding | High | A day is missing, or a record changed | See Common failures. The audit is manual today (see Open items) |

**Service level indicators** (from the spec; checked weekly with the audit and the inbox, over the evaluation):

| SLI | Target | How to measure |
| --- | --- | --- |
| Trading days with a complete record (selection, entry, exit) | At least 98% | `eval:audit`: no `missing_day`; count `no_trade` days by reason on the scorecard |
| Daily report delivered | At least 98% of trading days | Count the report emails against trading days |
| Owner told before the open when no selection could be made | At least 98% of such days | Each "no selection" day has an email before 09:15 IST |

**Log events** in the job output (bounded labels; never a price, headline or token): `evaluation.ranked`, `evaluation.selected`, `evaluation.no_selection`, `evaluation.news_unavailable`, `evaluation.settled`, `evaluation.closed_day`, `evaluation.costs_recalculated`; the Worker also logs `evaluation.stored` with the record kind.

## Dashboards

None as code (deferred). Use: the Track record screen (scorecard and day list); GitHub Actions run history for the four workflows; `npx wrangler tail` for Worker log lines; `GET /evaluation/report` for the raw public view.

## Common failures

| Symptom | Likely cause | Diagnosis | Fix |
| --- | --- | --- | --- |
| "Selection did not finish" email | Select job error: Worker down, wrong secret, Upstox error | Actions → evaluation-select → the failed step's log (messages carry no secrets) | Fix, then run `evaluation-select` by hand before 09:15 IST |
| Selection exists but `newsUnavailable` is true | No Upstox session at 08:20 IST (login not done) | Day detail shows "news could not be read" | Log in earlier. Not an error; recorded and allowed |
| `no_ranking` reason | Rank job did not run or failed the evening before, and no token for a fallback ranking | Actions → evaluation-rank, previous day | Nothing for today. Fix for tomorrow |
| Day recorded `no_trade: data_unavailable` | No token at settle time, Upstox down, a zero-volume first bar, or an earlier day settled late | Log line `evaluation.settled` with the reason; the day detail | The record cannot be changed. The day is not a trade and is not counted. Log in before the close next time |
| `eval:audit`: `missing_day` | Settle did not run for a weekday (workflow disabled or failed) | The date in the finding | Record the gap honestly: run `eval:settle -- --date <that day>` locally with the secret; it writes `no_trade: data_unavailable` without reading prices. The finding then clears |
| `eval:audit`: `hash_mismatch` | A record changed outside the app, or a partial write | The date and kind in the finding | Treat as an integrity incident: do not edit more; read the stored record and hash with the ledger endpoint, and decide whether to restart the evaluation (Rollback, item 5) |
| `eval:audit`: `lookahead_generated_after_open` | A selection or ranking stamped after 09:15 got stored | The date | Should be impossible (refused at the write). If it appears, the Worker check failed: roll back the Worker and investigate |
| Worker answers 401 to the jobs | `SCAN_SHARED_SECRET` unset or different between GitHub and the Worker | `wrangler secret list`; compare values you set | Set the same secret on both sides |
| Worker answers 413 | A write body over 256 KB | Should not happen with real records | Check what the job is sending |
| Report email arrives without the evaluation section | Fallback line present (ledger unreadable) or the settle step failed | Report body; Actions → daily-report | Check the Worker; run `eval:settle` by hand after 15:30 IST if the day is still unrecorded |
| Scorecard says "provisional" | Placeholder rates are still in use | Expected until real rates are recorded | `docs/EVALUATION.md`, "Recording your real costs" |
| A workflow runs late | GitHub delays cron runs | Run start time in Actions | None; the select job starts early on purpose |

## Security and privacy incidents

- **Secret exposed** (`SCAN_SHARED_SECRET` or `RESEND_API_KEY` seen in a log, email or commit): rotate at once: set a new `SCAN_SHARED_SECRET` on the Worker and in GitHub together, revoke and replace `RESEND_API_KEY` in Resend. Then check `eval:audit` for unexpected records.
- **Records changed without a hash** (audit errors): treat as tampering; see `hash_mismatch` above.
- **Personal data**: this feature stores none. If any appears in a record or log, stop the jobs, remove it, and treat it as a privacy incident (GDPR's 72-hour notification clock applies once a personal-data breach is known).
- Escalation: the owner is the only operator; for a data-licence or regulatory question, the README names securities counsel before any wider use.

## Mobile release

Not applicable (profile `mobile` is off; the app is a web app).

## On-call handover

What the next person must know:

1. Records are written once. A wrong record cannot be fixed, only explained (a later policy entry or a restart).
2. The start date, not the code, decides which days count. Everything before it is the shadow run.
3. Never run rank or settle before 15:30 IST, or select after 09:15 IST: the tools refuse, which is deliberate.
4. A missed settle is recorded as "data unavailable" and is never valued from other prices.
5. Alerts are emails and job status. The audit is run by hand.
6. Where the rules live: `specs/003-paper-trading-evaluation/contracts/`, the owner's guide `docs/EVALUATION.md`.

## Open items before go-live

1. **Schedule `eval:audit`** (weekly) so a gap or a changed record emails the owner without anyone remembering to run it; today it is manual.
2. **Rollback rehearsal**: there is no non-production environment, so rehearse during the shadow run: disable a workflow and enable it again, and run `wrangler rollback` once outside market hours.
3. **Edge cases not built** (analysis finding E1): corporate actions, shortened sessions, a halted stock beyond the data checks, and reporting across a capital change. Decide whether they are in scope for the first release.
4. **Runbook entries for alerts as code**: none exist because alerts are deferred; add them when a backend is chosen.

## Release readiness checklist

Strict mode: an unchecked MUST item holds the gate.

- [x] Review verdict PASS WITH WARNINGS (R7 to R9 open and accepted, see `review.md`)
- [ ] QA sign-off recorded in `testplan.md` (pending: the live and manual cases are not run)
- [ ] Alerts as code linked to this runbook: **not met**; waived by the recorded exception (`docs/guardrails-exceptions.md`, observability, expires 2027-02-27). The owner must confirm the waiver
- [ ] Rollback tested in a non-production environment: not done; rehearse in the shadow run (Open items, 2)
- [ ] Secrets and config present in the target environment: to verify (`SCAN_SHARED_SECRET` on the Worker and in GitHub, `RESEND_API_KEY`, variable `REPORT_TO`)
- [x] Change ticket / approval: not needed (single owner)
- [ ] Docs updated: `docs/EVALUATION.md` and `docs/BUSINESS_USE_CASE.md` are done; there is no CHANGELOG file in the repository

**Readiness**: not ready to start the schedule. Missing: QA sign-off, secrets check, rollback rehearsal, the alerts waiver confirmation, and the Worker deploy (T055), shadow run (T056) and start date (T057).
