# Data Model: Six-Month Paper Trading Evaluation

All records are JSON values stored one per day under the key shown. Dates are trading dates in IST, `YYYY-MM-DD`. Times are IST `HH:MM`. Money is in rupees; percentages are fractions (0.02 = 2%). Records are validated at every boundary with a schema in `src/lib/evaluationSchemas.ts`; unknown extra fields are tolerated, missing or mistyped required fields are rejected.

## Integrity

Every stored record is written once. With it the proxy stores a SHA-256 of the record's canonical JSON (keys sorted) under `eval:hash:<kind>:<date>` (policy: `eval:hash:policy:<effectiveFrom>`). The audit recomputes the hash from the stored record and compares: any change to a record that was not accompanied by a matching hash is reported. This shows accidental or partial change; it does not stop someone with direct access to the key-value store who rewrites both keys.

## Policy (`eval:policy:<effectiveFrom>`, one write-once entry per date)

Pass mark, capital and trade parameters in force, as dated entries; the entry with the latest `effectiveFrom` not after a given day applies to that day.

| Field | Type | Constraint | Notes |
|---|---|---|---|
| effectiveFrom | date | required | First day the entry applies |
| reason | string | required, 1 to 300 chars | Why it was set or changed (FR-011) |
| capital | number | > 0, default 20000 | Virtual capital |
| positionFraction | number | 0 < x ≤ 1, default 0.40 | Max share of capital in the trade (FR-003) |
| stopFraction | number | 0 < x < 1, default 0.02 | Stop below entry (FR-004) |
| slippageBps | number | ≥ 0, default 10 | Per leg, applied to entry, close exit and stop exit |
| minTrades | integer | ≥ 1, default 100 | Completed trades needed for a verdict |
| maxDayLossFraction | number | 0 < x < 1, default 0.01 | Worst single day, as a share of capital |
| maxDrawdownFraction | number | 0 < x < 1, default 0.05 | Peak-to-trough, as a share of capital |
| rateSetId | string | required | Which cost rate set applies |

Before the first entry exists, built-in defaults with the values above apply (the shadow-run period). Rules: entries are only appended; a new entry's `effectiveFrom` must be strictly later than the latest existing one; a change takes effect for later days only and the scorecard shows that a change was made.

## Cost rate set (in code, versioned)

| Field | Type | Constraint | Notes |
|---|---|---|---|
| id | string | required, unique | e.g. `provisional-2026-11` |
| asOf | date | required | When the rates were taken |
| verified | boolean | required | `false` until the owner records real rates |
| rates | object | required | The existing cost fields: brokerage per order and its cap, STT, exchange charge, SEBI fee, GST, stamp duty |

Rule: any figure computed with a set where `verified` is false is labelled provisional.

## Ranking (`eval:rank:<date>`, write once)

The ranking made after the close of the previous trading day for `date`.

| Field | Type | Constraint | Notes |
|---|---|---|---|
| date | date | required | The trading date the ranking is for |
| basedOnDate | date | required | The completed day whose data was used; earlier than `date` |
| generatedAt | timestamp | required | Must be earlier than the open of `date` |
| universe | list of symbols | required, 1 to 60 | The Nifty 50 symbols considered that day |
| entries | list | required | Per symbol: symbol, score, scoreMax, volumeZScore, rank, `ineligibleReason` (optional) |
| tiebreak | string | required | The rule used, for example `volumeZ-then-symbol` |

## Selection (`eval:selection:<date>`, write once)

The stock chosen for the day.

| Field | Type | Constraint | Notes |
|---|---|---|---|
| date | date | required | Trading date |
| status | enum | `selected` or `none` | |
| symbol | string | required when `selected` | |
| rank | integer | ≥ 1 | Position in the ranking, 1 if no skip |
| skipped | list | optional | Per skipped stock: symbol, headline text, matched rule |
| newsUnavailable | boolean | required | True when overnight news could not be read |
| reason | string | required when `none` | `no_ranking`, `all_candidates_skipped`, `no_token_and_no_ranking`, `data_unavailable` |
| generatedAt | timestamp | required | Earlier than the open of `date` |
| rankRef | key | required when `selected` | The ranking record it came from |

## Day record (`eval:trade:<date>`, write once)

One record per trading date, of one of three kinds.

| Field | Type | Constraint | Notes |
|---|---|---|---|
| date | date | required | |
| kind | enum | `trade`, `no_trade`, `closed` | `closed` = exchange did not trade (not counted) |
| reason | string | required for `no_trade` | `price_above_allocation`, `data_unavailable`, `no_selection`, `unfillable_close` |
| trade | object | required for `trade` | See below |
| index | object | required for `trade`, optional otherwise | Nifty 50 index open and close for the day, with bar times |
| settledAt | timestamp | required | |

### Trade (the value of `Day record.trade`)

| Field | Type | Constraint | Notes |
|---|---|---|---|
| symbol | string | required | Equals the selection's symbol |
| quantity | integer | ≥ 1 | Whole shares; at most `floor(capital × positionFraction / entryPrice)` |
| entryBar, exitBar | HH:MM | required | Bar times the prices came from |
| entryPriceRaw, entryPrice | number | > 0 | Raw bar price and price after slippage |
| exitPriceRaw, exitPrice | number | > 0 | Same, for the exit |
| stopPrice | number | > 0 | Entry price × (1 − stopFraction) |
| endedBy | enum | `stop` or `close` | |
| rateSetId, slippageBps | string, number | required | What applied at settlement |
| costs | object | required | Breakdown as reported at settlement: brokerage, STT, exchange, SEBI, GST, stamp, slippage, total. `slippage` is 0 because slippage is applied to the fill prices |
| gross, net | number | required | `gross − costs.total = net` (SC-003) |

## Scorecard (computed, never stored)

Computed from the Policy, the Day records and the rate set. Fields: trades completed, days recorded, no-trade days by reason, closed days, net result (₹ and % of capital), worst day (₹ and %), peak-to-trough (₹ and %), index comparison (₹ and %), per-criterion status (`met`, `not_yet`, `failed`), overall verdict (`pass`, `not_yet`, `fail`), `provisional` flag, and `policyChanged` flag.

## Day detail (computed, never stored)

For a trade day: the stored `Trade.costs` labelled "as first reported", and the costs recomputed from the stored fills under the rate set the policy names now (`costsCurrent`), each with its provisional label. Both are shown so a recalculation after real rates are recorded is visible and nothing first reported is lost.

## Relationships and state

- Ranking (1) → Selection (0..1) → Day record (1). Day record references Selection by date.
- A date moves through `ranked → selected | none → settled (trade | no_trade | closed)`. No backward transitions; every stored record is immutable (second write returns 409).
- Cost rate sets are referenced by id from Policy and from each trade.
