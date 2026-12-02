# Six-month paper evaluation

Written for: the owner, who will run and read this evaluation.

## What it is

A test, with no real money, of one question: **does the app's intraday rule earn money after costs?** Before risking ₹20,000, you want to see at least 100 completed paper trades and a pass mark agreed in advance. This is separate from the older multi-position paper trader, which is left untouched.

## The rule

Each trading day, one stock:

1. **After the close (16:10 IST):** rank the Nifty 50 using the existing technical score. Ties go to the higher volume z-score, then alphabetically.
2. **Before the open (08:20 IST):** walk down the ranking and skip any stock with a negative headline in the last 24 hours (the existing keyword rule). Select the first stock not skipped. If news cannot be read, take rank 1 and record that the news check was unavailable. If nothing qualifies, no trade is made and you get an email.
3. **Trade (simulated):** buy at the **first 5-minute bar's open (09:15)**, sell at the **close of the 15:10 bar (15:15 IST)** or at a **2% stop** if a bar reaches it first. Each fill is worsened by 10 bps of slippage. At most **40% of capital** goes into the trade, in whole shares. Bars after 15:10 are never used, so the position is closed before the brokers' 15:15 to 15:20 square-off.
   - **Entry (about 09:25 IST, `evaluation-entry`):** records the buy once the first bar is complete.
   - **Exit (about 15:20 IST, `evaluation-exit`):** records the sell (the stop, or the 15:10 close) once that bar is complete.
4. **Settle (about 15:47 IST, before the daily report):** build the day's record from the stored entry and exit (or work out any that is missing from the candles), with its costs, gross and net. A trade shows whether each side was recorded live or settled later.

If the first price is too high to buy one share inside the 40% limit, or data is missing, the day is recorded as "no trade" with the reason. A later stock is never substituted.

## The pass mark

Evaluated once there are **at least 100 completed trades**. All of these must hold:

| Criterion | Limit |
|---|---|
| Completed trades | 100 or more |
| Net result after costs | Above zero |
| Worst single day | Loses no more than 1% of capital |
| Peak-to-trough fall of the running total | No more than 5% of capital |
| Beats the Nifty 50 | Net result exceeds what the same money would have made following the index from open to close |

A breach of the worst-day or fall limit is shown as soon as it happens, even before 100 trades. Exchange-closed days are not counted. The scorecard shows **Pass**, **Fail** or **Not yet decided**, with each criterion marked **Met**, **Not yet** or **Failed** in words and icons, not colour alone.

## Reading the evaluation

- **App:** the *Track record* section has a scorecard and a list of days. Choose a day to see its ranking, selection time, any skipped stock with the headline and rule, the fill prices, and the costs both as first reported and as recomputed now.
- **Email:** the daily report ends with an evaluation section: today's trade or no-trade reason, running net result, trades completed out of 100, and the standing.
- **Provisional:** until real costs are recorded, every result is labelled provisional.

## Setting the start date and changing the policy

The evaluation counts from the first policy entry. Days before it are the shadow run and are not counted.

```text
npm run eval:policy -- --from 2027-01-04 --reason "evaluation start"
```

Changing anything later is a new, dated entry that applies from its date forward; old entries are never edited. `--reason` and `--from` are required, and `--from` must be later than the latest entry. Optional overrides: `--capital`, `--position-fraction`, `--stop-fraction`, `--slippage-bps`, `--min-trades`, `--max-day-loss`, `--max-drawdown`, `--rate-set`. Add `--dry-run` to see the entry without storing it. The scorecard shows that the pass mark was changed.

## Recording your real costs

The shipped rates are placeholders (labelled provisional). To record the ones you really pay:

1. In `src/engine/evaluation/policy.ts`, add a rate set to `RATE_SETS` with a new `id`, today's date in `asOf`, `verified: true`, and your brokerage plan and charges in `rates`.
2. Run `npm run eval:policy -- --from <date> --reason "recorded real rates" --rate-set <id>`.
3. Deploy the app. Every earlier day is recomputed from its stored fills under the new rates and the provisional label clears. The figures as first reported stay visible in each day's detail.

## Daily care

- **Log in to Upstox every morning before 08:20 IST.** Without a stored session, the selection falls back to the stored ranking with no news check (or no trade).
- The repository needs the variable `REPORT_TO` (who gets the notices) and the secrets `SCAN_SHARED_SECRET` and `RESEND_API_KEY`.
- If the select job fails or no stock is selected, you get an email before the open.

## Running a job by hand

Records are written once and cannot be fixed, so the jobs refuse to run at the wrong time:

- **Rank and settle** only after 15:30 IST, and only for today. An earlier day is not re-read from the data source; settling an earlier day records "data unavailable" without any prices.
- **Select** only before 09:15 IST.

The full operating guide, including deploy, rollback and common failures, is in `specs/003-paper-trading-evaluation/runbook.md`.

## Checking the record

```text
npm run eval:audit
```

Read-only. It recomputes each stored record's hash, checks that nothing was stamped at or after the open, and reports any weekday with no day record. It exits with an error if anything is wrong. This shows accidental or partial change; it cannot stop someone with direct access to the key-value store from rewriting a record and its hash.

## Rollback

- Disable the four workflows `evaluation-rank`, `evaluation-select`, `evaluation-entry` and `evaluation-exit` in GitHub, and remove the `eval:settle` step from `daily-report.yml`. The existing report keeps working on its own.
- The proxy can be rolled back with `wrangler rollback`. Stored records are not deleted.

## Known limits

- Write-once is best effort: the key-value store has no compare-and-set and replicates with a short delay.
- Only the latest ranking is in the public report, so older days show their selection and inputs but not the full ranking.
- The intraday data endpoint's behaviour before the open is unverified; it matters only when no evening ranking exists.
- Not handled yet: corporate actions, shortened sessions, a halted stock at the open.
- Upstox only. A day with only a Groww session has no token and no trade.

## Notes: no-network check (2026-11-29)

Quickstart steps 1 to 3 were run locally: the rule tests (11 files, 132 tests) and proxy tests (3 files, 24 tests) pass, and the three dry runs work end to end (`eval:rank` made 4 ranked entries; `eval:select` skipped the stock with the probe headline and selected the next; `eval:settle` ended a trade at the close). Steps 4 and 5 need the live services and are not done.

## Scheduling (changed 2026-12-02)

GitHub's own `schedule:` trigger ran this repo's jobs 6 to 18 hours late (the 5-minute screener scan about once a day), so the jobs that must run inside a time window refused or missed it. The jobs are now started **on time by a Cloudflare cron trigger** on the Worker (`server/upstox-proxy/src/scheduler.ts`), which starts the same GitHub workflows with `workflow_dispatch`. The trigger fires every 5 minutes, 07:30 to 16:25 IST, Monday to Friday, and starts:

| IST | Workflow |
|---|---|
| 08:20 | `evaluation-select` |
| 09:25 | `evaluation-entry` |
| 09:15 to 15:30, every 5 min | `screener-scan` |
| 15:20 | `evaluation-exit` |
| 15:45 | `daily-report` (settles the day, then sends the report) |
| 16:10 | `evaluation-rank` |

It needs the Worker secret `GITHUB_DISPATCH_TOKEN`: a fine-grained GitHub token for this repo with **Actions: read and write** and nothing else. Without it the trigger logs `scheduler.no_token` and starts nothing. Each start is logged as `scheduler.dispatch` with the workflow name, `ok` and the HTTP status (never the token). Any workflow can still be run by hand from the Actions tab.
