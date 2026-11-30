# Research: Six-Month Paper Trading Evaluation

All unknowns from the spec are resolved here. Evidence is the existing code unless a source is named. Nothing below needed a new external service.

## R1 — When the three jobs run

- **Decision**: Three scheduled steps on weekdays, using the same pattern as the existing workflows (off-round minutes, `node-version-file: .nvmrc`, `permissions: contents: read`).
  1. **Rank** after the close, about 16:10 IST (cron `40 10 * * 1-5` UTC): rank the Nifty 50 from the day's completed 5-minute candles and store the ranking for the **next** trading day.
  2. **Select** before the open, about 08:20 IST (cron `50 2 * * 1-5` UTC; early on purpose: GitHub can delay scheduled runs, and a selection stamped at or after 09:15 is refused, so the run keeps a margin of about an hour): take the stored ranking, apply the overnight news skip, and store the day's selection. If no ranking exists, try to build one from the previous day's candles; if that fails too, record "no selection" and email the owner.
  3. **Settle** after the close, inside the existing daily-report workflow (10:17 UTC, about 15:47 IST), as a step **before** the report: build the day's trade from the day's candles and store it.
- **Rationale**: The morning broker login happens around 09:00 to 09:25 IST (the login check runs at about 09:27). A selection job that needed the day's token before 09:15 would often fail. Ranking in the evening uses the token that is still valid then. The morning job then needs a token only for news, and spec FR-001 already allows "news unavailable".
- **Alternatives considered**: One job at 09:00 that does everything (fails when the owner logs in late); ranking at 09:05 from prior-day history (needs the historical-candle endpoint, whose 5-minute date limit is unverified).

## R2 — Data for ranking and settlement

- **Decision**: Use the same 5-minute intraday candle endpoint the scan and the report already use. After the close it returns the whole day, so it serves both the evening ranking and the settlement. Nothing new is called.
- **Rationale**: It is proven in production use here and avoids the unverified historical limits (research.md in the assessment).
- **Alternatives considered**: Historical-candle endpoint for the previous day (extra, unverified); daily candles (the existing technical score needs 5-minute bars).

## R3 — Ranking rule

- **Decision**: Reuse `computeTechnicalScore` (score out of 60) on the day's completed candles, rank descending. Tiebreak in this order: higher volume z-score, then symbol alphabetical. Stocks whose score cannot be computed (too little data) are listed at the bottom and are never selected. The stored record contains the full ranking and each input.
- **Rationale**: Matches the clarified rule (prior-day data and the existing score), keeps one scoring implementation, and makes the choice repeatable.
- **Alternatives considered**: A new composite score (no evidence it is better, and the project has not yet shown the current one earns); picking by gap or momentum at the open (uses data from the day being traded, which the spec forbids).

## R4 — Overnight news skip

- **Decision**: Fetch the last 24 hours of news for the top 10 ranked stocks through the news call the scan already makes (up to 30 keys per call). Walk the ranking from the top and select the first stock whose headlines do not match the existing `newsVeto` keyword rule. If the news call fails or there is no token, select the top-ranked stock and set `newsUnavailable = true`. If all 10 are vetoed, record "no selection: all top candidates skipped".
- **Rationale**: Reuses a tested rule (clarified), bounded to 10 candidates so the call volume stays small.
- **Alternatives considered**: Checking all 50 (more calls, little benefit); blocking the day when news is unavailable (would silently reduce the number of trades because the token is often not there before 09:15).

## R5 — Entry and exit prices

- **Decision**: Entry = open of the first 5-minute bar of the day (09:15). Close exit = close of the **15:10 bar (ends 15:15)**, changed on 2026-11-30 from the last bar (15:25 to 15:30) so the position is closed before brokers' automatic intraday square-off; entry and exit are also recorded live by their own jobs. Both are worsened by the slippage allowance. The price source (bar times) is stored on every trade.
- **Rationale**: These are the prices the candle data offers and they are traceable. **Caveat to record**: NSE's official closing price is a volume-weighted average of the last 30 minutes, not the last traded price. The last bar's close is used here; the difference is small for liquid stocks and is stated, not hidden.
- **Alternatives considered**: Daily-candle open and close (closer to official but a second data call and no times); a modelled fill price (adds complexity without more truth).

## R6 — Slippage allowance (spec left this to planning)

- **Decision**: 10 basis points (0.10%) per leg on entry, close exit and stop exit, configurable in one versioned policy value and shown on every trade. The existing mid-day allowance is 3 basis points; the open and close are more volatile, so this is deliberately more cautious.
- **Rationale**: A cautious allowance guards against a flattering result. It is an assumption, not a measurement; it should be revisited once the owner has real fills.
- **Alternatives considered**: 3 bps like the existing trader (optimistic at the open); 20 bps (so punishing that few rules could pass).
- **Consequence to know about**: with a 2% stop, 40% of capital, 10 bps per leg and the capped brokerage, a full stop-out costs about 0.99% of capital, which leaves almost no room under the 1% worst-day mark. A stop that fills below its level on a gap would breach it. This is a risk to the pass mark, not a defect, and is recorded in the plan's risks.

## R7 — Cost model and "provisional"

- **Decision**: Reuse the existing round-trip cost calculation with the existing paper rates. Slippage is applied once, to the fill prices (FR-003, FR-004), so the cost calculation runs with zero slippage and the breakdown's slippage line is 0; charging it in both places would count it twice. Costs are **derived**: each trade stores quantity, fill prices, bar times and the rate-set version; the breakdown shown is computed from them. A rate set carries `verified: boolean` and an `asOf` date. While `verified` is false, every figure and the scorecard are labelled provisional. Recording real rates means adding a new rate set with `verified: true`; the scorecard then recomputes every day from stored fills (FR-012).
- **Rationale**: Recalculation is automatic and cannot disagree with the stored data. The trade keeps the breakdown that applied when it was settled so the history shows what was reported then.
- **Alternatives considered**: Storing only final costs (cannot be recomputed); editing old records (breaks immutability).

## R8 — Storage and immutability

- **Decision**: Use the same key-value store the proxy already owns. Keys: `eval:rank:<date>`, `eval:selection:<date>`, `eval:trade:<date>` (a trade or a no-trade/closed record), `eval:policy:<effectiveFrom>`. The proxy accepts a write for a date only once (a second write returns 409 and changes nothing) and stores a SHA-256 of the record beside it (`eval:hash:<kind>:<date>`). Policy entries are one write-once key per effective date, each strictly later than the last. Reading the whole ledger lists keys by prefix. `eval:audit` recomputes every hash and checks for missing days (contracts/settlement-and-scorecard.md, Audit).
- **Rationale**: Satisfies FR-002 (cannot be altered afterwards) with a server rule, not a convention. One key per day avoids rewriting a growing record, and a failed write cannot damage earlier days.
- **Limit (stated, not hidden)**: Workers KV has no compare-and-set and replicates with a short delay, so write-once is a read-then-write check, and the hash shows later change but cannot stop someone with direct access to the namespace who rewrites both keys. Acceptable for a single-owner paper ledger. A Durable Object would make writes strictly atomic if that ever matters.
- **Alternatives considered**: One growing ledger value (a partial write could corrupt history); files in the repository (needs a commit from a scheduled job and mixes data with code).

## R9 — Who can read what

- **Decision**: Writes need the existing shared secret. Reads of the ledger (`GET /evaluation/report`) are open, like the existing `/paper/report`, because the app has no sign-in. The data is simulated trades and public market data only.
- **Rationale**: Consistent with the current Track record screen. This relaxes the spec's earlier "visible only to the owner" wording, so NFR-003 was reworded and the deviation is recorded in Complexity Tracking.
- **Alternatives considered**: Secret-gated reads (the app cannot hold a secret safely); making the screen email-only (loses the scorecard in the app).

## R10 — Benchmark

- **Decision**: At settlement, also read the Nifty 50 index 5-minute candles for the day and store the index's open (first bar) and close (last bar) with the trade. The comparison is the sum over the traded days of the index's open-to-close percentage change, applied to the same capital allocation as the trade, against the sum of the trade net results.
- **Rationale**: Clarified: same hours on the same days. The index key already exists in the project's index list.
- **Alternatives considered**: Continuous holding of the index (different exposure, rejected in clarification).

## R11 — Closed days and gaps

- **Decision**: If the day's candles are empty for every Nifty 50 stock and the index, the day is recorded as `closed` (holiday) and does not count. If candles exist for the index but not for the selected stock, record "no trade: data unavailable" and email nothing extra (it appears in the daily report).
- **Rationale**: The code has no exchange-holiday calendar (the market-hours helper covers weekdays only). Detecting closure from data avoids maintaining a list that goes out of date.
- **Alternatives considered**: A holiday list in the code (goes stale; one wrong entry corrupts the day count).

## R12 — Protective stop in settlement

- **Decision**: Walk the day's bars in order starting with the entry bar. At the first bar whose low is at or below the stop price, exit at the stop price, or at that bar's open if it is lower (a gap), then worsen by slippage. If no bar triggers, exit at the close. If a bar's range contains the stop and also a higher price, the stop is assumed to hit (same convention as the existing trader).
- **Rationale**: Conservative and consistent with the existing assumption; uses only data a real stop order would have seen.
- **Alternatives considered**: Ignoring gaps (flattering); intra-bar tick data (not available).

## R13 — Scorecard and verdict logic

- **Decision**: One pure function computes the scorecard from the ledger and the rate set. A criterion is `met`, `not_yet`, or `failed`. Before the 100th completed trade, the net-result and benchmark criteria are `not_yet`; the worst-day and peak-to-trough criteria are `failed` immediately if breached (a breach can only be repaired by the owner changing the pass mark, which is recorded). The overall verdict is `fail` if any criterion has failed, `not_yet` if none has failed but fewer than 100 trades are done, else `pass`.
- **Rationale**: A limit breach on day 20 should not wait for day 100 to be shown, and the owner can see early whether the mark is achievable.
- **Alternatives considered**: Only judging at day 100 (hides an early breach).

## R14 — Notifications and observability

- **Decision**: Reuse the existing email provider path from the login check for the "no selection before the open" notice. The select workflow ends with a step that runs only when the job failed (`npm run eval:notice`), so the owner is told even if the job dies before its own handling runs. Emit structured log events with bounded labels: `evaluation.ranked`, `evaluation.selected`, `evaluation.no_selection{reason}`, `evaluation.news_unavailable`, `evaluation.settled{outcome}`, `evaluation.closed_day`, `evaluation.costs_recalculated`. SLIs come from the job summaries.
- **Rationale**: Same approach as the guardrails baseline (spec 002), no telemetry backend is configured.
- **Alternatives considered**: Full OpenTelemetry (out of scope, as in spec 002).

## R15 — Keeping the existing trader untouched

- **Decision**: New key prefix, new schemas, new script and workflows. The existing `paper:*` keys, `run-screener-scan.ts` paper logic and the three-capital books are not edited. The daily report gains one added section that reads the evaluation ledger.
- **Rationale**: Satisfies FR-015 and SC-007 with a boundary a reviewer can see.
- **Alternatives considered**: A fourth "book" inside the existing ledger (shares the schema and the write path, so a bug here could damage the existing record).
