# Contract: Selection, settlement and scorecard rules

These rules are the testable core. They live in pure functions with no network or clock access; the scripts supply data and the time. Each rule has a test (see tasks, to be generated).

## Ranking

- Input: the day's completed 5-minute candles per Nifty 50 symbol.
- A symbol with too little data for the existing technical score is `ineligible` and never selected.
- Rank by score descending; ties by higher volume z-score; then by symbol A to Z. The tiebreak name is stored.
- Same input always gives the same output.

## Selection

- Input: the ranking for the date and, if available, the last 24 hours of headlines for the top 10.
- Walk ranks from 1. Skip a stock when `newsVeto` (the existing keyword rule) returns a headline; store the skip. Select the first stock not skipped.
- No headlines available (call failed or no token): select rank 1 and set `newsUnavailable`.
- All 10 skipped: `status: none`, reason `all_candidates_skipped`.
- No ranking and none can be built: `status: none`, reason `no_ranking`.
- `generatedAt` must be before 09:15 IST of the date; any input dated on or after the open is rejected.

## Settlement

Given the day's 5-minute candles for the selected stock and the Nifty 50 index, the policy and the rate set:

1. No candles for the index and all stocks → `closed`.
2. No selection, or no candles for the selected stock → `no_trade` with the reason.
3. Entry raw price = open of the first bar; entry price = raw × (1 + slippageBps/10000). `quantity = floor(capital × positionFraction / entryPrice)`. If quantity < 1 → `no_trade: price_above_allocation`.
4. `stopPrice = entryPrice × (1 − stopFraction)`.
5. For each bar in time order from the entry bar: if `low ≤ stopPrice`, exit at `min(stopPrice, bar open)` (the bar open only if it is lower, a gap), `endedBy: stop`. If the bar also reaches higher prices, the stop is still assumed to hit.
6. If no bar triggers, exit at the close of the **15:10 bar** (it ends 15:15 IST), `endedBy: close`. Bars after 15:10 are never used, for the stop, the exit or the index close (amendment 2026-11-30).
7. Exit price = raw × (1 − slippageBps/10000).
8. `gross = (exitPrice − entryPrice) × quantity`; costs from the round-trip calculation with the stored rate set; `net = gross − costs.total`.
9. If no bar reached the stop and the 15:10 bar is missing, record `no_trade: unfillable_close` and flag the day for the owner; never value it with a guessed price. A stop that filled earlier still stands even when the session data is short.
10. Store the index open and the close of the 15:10 bar with their bar times.
11. **Live entry and exit (amendment 2026-11-30).** Steps 3 to 7 are also run by two jobs as the day happens: `entry` (about 09:25 IST, once the first bar is complete) stores an `entry` record (symbol, quantity, bar, raw and filled price, stop price, rate set, slippage), and `exit` (about 15:20 IST, once the 15:10 bar is complete) stores an `exit` record (symbol, bar, raw and filled price, `endedBy`). Both are write-once with a stored hash (`POST /internal/evaluation/entry|exit/{date}`, 409 on a rewrite), and the Worker refuses an entry stamped before 09:20 IST or an exit before 15:15 IST. Settlement uses a stored entry or exit as it is and marks the trade `entrySource` / `exitSource` as `live`; one that is missing is worked out from the candles by the same rules and marked `settle`. Nothing is stored for an entry or exit that cannot be priced; the day is then settled as a no-trade day with the reason.

## Scorecard

- Completed trades = day records of kind `trade`. `closed` days are excluded from every count; `no_trade` days are listed separately and are not completed trades.
- Net result = sum of net, recomputed with the **current** rate set for the policy in force on each day (FR-012).
- Worst day = the most negative net for one day, as a share of capital in force that day. Peak-to-trough = largest fall from a cumulative high to a later low of cumulative net, as a share of capital.
- Index comparison = sum over trade days of (index close ÷ index open − 1) × (quantity × entryPrice), against the sum of net results.
- Criteria and status:

| Criterion | met | failed | not_yet |
|---|---|---|---|
| Trades ≥ minTrades | yes | never | fewer than minTrades |
| Net result > 0 | trades ≥ min and net > 0 | trades ≥ min and net ≤ 0 | trades < min |
| Worst day ≤ maxDayLossFraction | no breach so far and trades ≥ min | any day breached | no breach so far, trades < min |
| Peak-to-trough ≤ maxDrawdownFraction | as above | breached | as above |
| Beats index comparison | trades ≥ min and net > comparison | trades ≥ min and not | trades < min |

- Overall: `fail` if any criterion failed; else `pass` if all are met; else `not_yet`.
- Flags: `provisional` when the rate set is unverified; `policyChanged` when the policy list has more than one entry.

## Audit (read-only; `npm run eval:audit`)

Input: every stored policy entry and record with its stored hash, and the current time. Output: findings (dates and codes only, never record values) and counts. Any `error` finding makes the audit fail (non-zero exit); `warning` findings are reported only.

| Check | Code | Severity |
|---|---|---|
| Stored hash missing | `missing_hash` | error |
| Recomputed hash differs from the stored hash (record changed since written) | `hash_mismatch` | error |
| Record fails its schema | `invalid_record` | error |
| Record stored under a date other than the one it states | `key_date_mismatch` | error |
| Ranking or selection stamped at or after 09:15 IST of its day | `lookahead_generated_after_open` | error |
| Selection cites a ranking that is not stored | `missing_rank_ref` | error |
| Trade in a different stock from the selection, or with no selection | `symbol_mismatch`, `trade_without_selection` | error |
| **A due weekday has no day record** | `missing_day` | error |
| A due weekday has no selection or no ranking | `missing_selection`, `missing_rank` | warning |

**Due weekdays**: every Monday to Friday from the earliest policy `effectiveFrom` (or, before any policy exists, the earliest stored record) up to the latest weekday whose settlement is due, meaning today once it is 17:00 IST or later, otherwise the previous weekday. Weekends are never expected. An exchange holiday is expected to have a `closed` day record (written by settle); a holiday with no record is reported, because it means settle did not run.
