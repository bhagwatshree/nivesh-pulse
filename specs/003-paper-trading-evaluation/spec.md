# Feature Specification: Six-Month Paper Trading Evaluation (One Stock a Day)

**Feature Branch**: `try-speckit` (spec directory independent of branch)

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: the go-decision handoff in `.specify/assessments/nivesh-pulse-use-case/decision.md` (the command was run with no text of its own). In short: for at least 100 completed trades, run the owner's simple intraday rule on paper only. Each day pick one best Nifty 50 stock, buy it at the 09:15 IST open and sell it at the 15:30 IST close, record it as an intraday transaction net of costs, and judge the record against a pass mark before any real money is committed.

## Clarifications

### Session 2026-11-29

- Q: How should the system choose "the best stock" each morning before 09:15? → A: Rank the Nifty 50 using only the previous trading day's completed data and the existing technical score, then skip any stock with a serious negative overnight headline and take the next-ranked stock. Ties are broken by a fixed, recorded rule.
- Q: What price should the simulated buy at 09:15 and sell at 15:30 use? → A: The opening price (first 5-minute bar) and the closing price (last 5-minute bar), each worsened by a stated slippage allowance (buy a little higher, sell a little lower).
- Q: Should a trading day with no trade count towards the 100 days? → A: No. Only completed trades count, so the pass mark is always judged on at least 100 real trades; no-trade days are still recorded with a reason and reported.
- Q: What should the "holding the Nifty" comparison measure? → A: The Nifty 50 index moving from the 09:15 open to the 15:30 close, summed over the same traded days, so both sides are exposed to the same hours. The pass mark requires beating this comparison. *(Amended 2026-11-30: the hours are now 09:15 to 15:15, see below.)*

### Amendment 2026-11-30 (before the start date was set; no trade has been counted)

- Q: Should the entry and the exit be recorded as they happen, and when is the position closed? → A: Yes. The entry is recorded about 09:20 IST, as soon as the first 5-minute bar is complete. The exit is recorded about 15:17 IST: the stop if the price reached it, otherwise the close of the 15:10 bar (the bar that ends at 15:15). The position is therefore closed before the 15:15 to 15:20 window in which brokers square off intraday positions, which models real trading better than selling at 15:30. This replaces the earlier exit at the close of the last bar (15:25 to 15:30). The Nifty comparison uses the same hours (09:15 open to the 15:15 close of the 15:10 bar). Each stored entry and exit is written once and never changed, like every other record; the daily settlement uses them, and works out any that is missing from the day's candles by the same rules and marks the trade as settled-later.
- Q: How much of the ₹20,000 should each daily trade use, and should it have a stop? → A: Up to 40% of the evaluation capital (the cap the existing trader already uses), with a protective stop 2% below the entry price; if the stop is not reached the position is sold at the close. This keeps a bad day near 0.8% of capital plus costs, so the 1% worst-day pass mark is achievable.
- Q: What counts as a "serious negative overnight headline" that makes the system skip a stock? → A: The existing keyword rule: a headline from the last 24 hours matching the rule the paper trader already applies (words such as fraud, probe, downgrade, penalty, default, resignation, regulator notice).

## User Scenarios & Testing *(mandatory)*

The only user is the owner, a retail trader trading their own account. No real money is used during the evaluation; the aim is a trustworthy record that supports a go or no-go decision on committing ₹20,000 afterwards.

### User Story 1 - A mocked trade is recorded every trading day (Priority: P1)

Each trading day, before the market opens, one stock from the Nifty 50 is chosen as that day's "best stock". The system then simulates buying it at the 09:15 IST opening price and selling it at the close of the 15:10 bar (15:15 IST), with the owner's evaluation capital, and records the day as an intraday transaction: stock, quantity, prices and times, every cost, gross result and net result. Nothing is left open overnight.

**Why this priority**: Without a complete daily record there is no evaluation. This is the minimum that produces evidence.

**Independent Test**: Run one trading day. Confirm exactly one recorded trade (or a recorded reason for none), with a buy at the open, a sell at the close, a full cost breakdown, and nothing carried to the next day.

**Acceptance Scenarios**:

1. **Given** a normal trading day on which the stop is not reached, **When** the day ends, **Then** one trade is recorded with entry at the 09:15 opening price, exit at the close of the 15:10 bar (15:15 IST), whole shares only using at most 40% of the evaluation capital, and no position remains open.
2. **Given** a recorded trade, **When** the owner views it, **Then** it shows quantity, entry and exit price and time, each cost item, gross profit or loss, and net profit or loss after costs.
3. **Given** the chosen stock costs more than the 40% allocation for even one share, **When** the day is processed, **Then** no trade is recorded for that day and the reason is shown.
4. **Given** the exchange is closed (weekend or holiday), **When** the day passes, **Then** a weekend has no record and a holiday is recorded as closed, and neither counts towards the evaluation length.
5. **Given** the price falls to 2% below the entry price during the day, **When** the day is processed, **Then** the trade is recorded as exited at the stop (or at the first available price if the price gaps below it), marked "stop", and nothing further is traded that day.

---

### User Story 2 - Every selection is free of hindsight and traceable (Priority: P1)

The "best stock" is chosen using only information that was known before the market opened. The ranking, the information it used and the time that information was current are stored when the choice is made and never changed afterwards. The owner can open any day and see why that stock was picked and trace the result back to the data, the rule and the costs.

**Why this priority**: A choice that quietly uses the day's own prices would make the whole record meaningless. Trust in the evidence depends on this.

**Independent Test**: For a sample of days, inspect each stored selection and confirm every input is dated before the market open and the stored ranking was not edited after the day began.

**Acceptance Scenarios**:

1. **Given** a day's selection, **When** it is stored, **Then** it includes the full ranking, each input used, and the time each input was last updated, all earlier than the open.
2. **Given** a stored selection, **When** the day has ended, **Then** it can be viewed but not altered.
3. **Given** the information needed to choose is missing or out of date at the open, **When** the day starts, **Then** no stock is chosen, no trade is made, and the day is recorded as "no trade: data unavailable". A stock is never chosen after the fact.

---

### User Story 3 - A scorecard judges the record against the pass mark (Priority: P2)

At any point the owner can see a scorecard that applies the agreed pass mark: days and trades completed, net result after costs, worst single day, peak-to-trough loss, and the result compared with the Nifty 50 index over the same open-to-close hours on the traded days. It states for each criterion whether it is met, not yet met, or failed, and gives an overall verdict that stays "not yet" until at least 100 trades are complete.

**Why this priority**: This turns months of records into the go or no-go decision the evaluation exists for.

**Independent Test**: Load a prepared set of recorded days and confirm the scorecard's numbers and per-criterion verdicts match hand calculations, including the "not yet" state before the 100th completed trade.

**Acceptance Scenarios**:

1. **Given** fewer than 100 completed trades, **When** the scorecard is viewed, **Then** the overall verdict is "not yet" and it shows how many completed trades remain.
2. **Given** 100 or more completed trades, **When** the scorecard is viewed, **Then** it shows pass only if net profit after costs is positive, the worst single day lost no more than 1% of capital, peak-to-trough loss was no more than 5%, and the result beat the Nifty 50 index over the same open-to-close hours on the traded days.
3. **Given** any criterion is failed, **When** the scorecard is viewed, **Then** the overall verdict is "fail" and names the failed criteria.
4. **Given** the pass mark values, **When** anyone changes them, **Then** the change is recorded with its date and reason and the scorecard shows that it was changed.

---

### User Story 4 - The daily report shows the day and the progress (Priority: P3)

The existing end-of-day report includes the day's mocked trade (or why there was none), the running net result, and progress towards the 100 completed trades, so the owner can follow the evaluation without opening the app.

**Why this priority**: Convenience and steady attention. The record itself already exists without it.

**Independent Test**: Run a day and confirm the report contains the trade or the no-trade reason, the running net result and the day count.

**Acceptance Scenarios**:

1. **Given** a completed day, **When** the report is sent, **Then** it states the stock, net result, running total and day count.
2. **Given** a day with no trade, **When** the report is sent, **Then** it states the reason and the unchanged running total.

---

### User Story 5 - Results are marked provisional until real costs are recorded (Priority: P3)

Until the owner records the brokerage plan and charges they actually pay, every result and the scorecard are labelled provisional and use the system's current cost assumptions. When real rates are recorded, all earlier days are recalculated with them and the labels are removed.

**Why this priority**: Costs decide whether the rules earn, so the owner must never mistake an estimate for a fact. The evaluation can start before this is known.

**Independent Test**: Record real cost rates and confirm that every earlier day's net result and the scorecard update and lose the "provisional" label.

**Acceptance Scenarios**:

1. **Given** real costs have not been recorded, **When** any result or the scorecard is shown, **Then** it is labelled provisional.
2. **Given** real costs are then recorded, **When** results are next viewed, **Then** every earlier day is recalculated and no longer labelled provisional.

---

### Edge Cases

- Exchange holidays, weekends and shortened sessions: only days the exchange trades count, and a shortened session is flagged.
- The chosen stock cannot be bought at the open (halted, limit-hit or no price): no trade, reason recorded.
- The chosen stock cannot be sold at the close (halted or limit-hit): the day is recorded as unresolved and flagged for the owner, never silently valued.
- A corporate action (split, bonus, dividend) takes effect on the trading day: the prices used for entry and exit must be adjusted consistently, or the day is flagged.
- The open and close are the most volatile moments, so fills may differ from the bar prices: the cost assumptions must include a stated allowance for this, and the owner can see it.
- The daily data job fails or is late: the owner is told before the open; no hindsight selection is ever made as a substitute.
- Two stocks tie for best: a fixed, recorded tiebreak applies so the result is repeatable.
- The Nifty 50 membership changes during the evaluation: the universe on each day is recorded with that day's selection.
- The evaluation capital changes: the change is recorded and results before and after are reported separately.
- The existing multi-position paper trader keeps running: its records and results must not change.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each exchange trading day, the system MUST choose exactly one stock from the Nifty 50 before the market opens, using only information available before the open, or record that no stock could be chosen and why. The choice ranks the stocks on the previous trading day's completed data and the existing technical score, skips any stock with a serious negative overnight headline (taking the next-ranked stock; "serious negative" means a headline from the last 24 hours that matches the same keyword rule the existing paper trader already uses, so one rule serves both), and breaks ties by a fixed rule that is recorded. If overnight news is unavailable, the day proceeds on the score alone and the selection is flagged "news unavailable".
- **FR-002**: The system MUST store, at the time of choosing, the full ranking, every input used, and the time each input was last updated, and MUST NOT allow them to be altered afterwards. The system MUST also be able to show, for any stored record, that it is unchanged since it was written.
- **FR-003**: The system MUST simulate buying the chosen stock at the opening price (the open of the first 5-minute bar, 09:15 IST), worsened by the slippage allowance (a higher price), in whole shares, using at most 40% of the evaluation capital (₹20,000 unless changed with a recorded reason).
- **FR-004**: The system MUST simulate selling the full position at the close of the 15:10 five-minute bar of the same day (15:15 IST; later bars are never used), worsened by the slippage allowance (a lower price), unless the price first falls to 2% below the entry price, in which case it MUST sell at that stop price (or at the first available price if the price gaps below it), worsened by the same allowance. No position may be carried overnight.
- **FR-005**: The system MUST apply brokerage, taxes, exchange charges and an allowance for slippage to every trade and show each cost item.
- **FR-006**: The system MUST record each day as an intraday transaction with stock, quantity, entry and exit prices and times, every cost item, gross result and net result.
- **FR-007**: The system MUST record every day without a trade, with a reason, and MUST distinguish exchange-closed days (not counted) from no-trade days on trading days (reported, but not counted towards the 100 completed trades). The system MUST detect and report any trading day that has no record, so a failed job never leaves a silent gap.
- **FR-008**: The system MUST NOT place real orders, use real money, or hold broker credentials for trading. This evaluation is paper only.
- **FR-009**: The system MUST provide a scorecard showing days and trades completed, net result after costs in rupees and as a percentage of capital, worst single day, peak-to-trough loss, and the result compared with the Nifty 50 index over the same open-to-close hours on the traded days.
- **FR-010**: The scorecard MUST apply the pass mark: at least 100 completed trades; net profit after costs positive; worst single day no more than 1% of capital; peak-to-trough loss no more than 5%; and a better result than the Nifty 50 index over the same open-to-close hours on the traded days. Until 100 trades are complete the overall verdict MUST be "not yet".
- **FR-011**: The pass mark MUST be fixed before results are viewed. Any change MUST be recorded with date and reason and MUST be visible on the scorecard.
- **FR-012**: Every result MUST be labelled provisional until the owner records the brokerage plan and charges they actually pay; recording them MUST recalculate all earlier days and clear the label. The scorecard and each day's detail show the recalculated figures, and the figures as first reported remain viewable.
- **FR-013**: The existing end-of-day report MUST include the day's trade or no-trade reason, the running net result and the day count.
- **FR-014**: The system MUST notify the owner before the market opens if that day's selection could not be made, including when the selection job itself fails to complete.
- **FR-015**: The evaluation MUST be recorded as a book separate from the existing multi-position paper trader, and MUST NOT change that trader's behaviour or records.
- **FR-016**: Any result MUST be traceable to the stored selection, the prices used and the cost breakdown.
- **FR-017**: Records MUST be retained for the whole evaluation and for at least 12 months after the owner's decision.

### Key Entities

- **Daily selection**: the stock chosen for one trading day, with the full ranking, the inputs (previous-day data, score and any overnight headline that caused a skip, with the rule it matched), the time each was last updated, the tiebreak used, and a "news unavailable" flag when it applies. Fixed once stored.
- **Mock trade**: one simulated intraday buy and sell with quantity, entry and exit prices and times, each cost item, how it ended ("stop" or "close"), and gross and net results. Linked to its daily selection.
- **No-trade day**: a trading day without a trade, with the reason.
- **Cost rates**: the brokerage, taxes, exchange charges and slippage allowance in use, with a flag for provisional or recorded as real, and the date.
- **Pass mark**: the agreed thresholds, with dates and reasons for any change.
- **Scorecard**: the computed summary of days, trades, results and per-criterion verdicts.
- **Evaluation capital**: the amount of virtual capital used, with any change history.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of exchange trading days in the evaluation have either a completed recorded trade or a recorded no-trade reason; there are no silent gaps.
- **SC-002**: In an audit of all stored selections, 0 use any information dated after the market open, and 0 were altered after storage.
- **SC-003**: 100% of recorded trades reconcile (gross result minus total costs equals net result) and 0 positions are open after 15:15 IST.
- **SC-004**: The owner can see the scorecard with a per-criterion verdict in under 10 seconds, and its figures match a hand calculation on a prepared sample of days.
- **SC-005**: The daily report is delivered on at least 98% of trading days.
- **SC-006**: After real cost rates are recorded, 100% of earlier days show figures recalculated under them (the figures as first reported stay viewable) and the provisional label is gone from every result.
- **SC-007**: Over the evaluation, the existing multi-position paper trader's records show 0 differences caused by this feature.
- **SC-008**: On at least 98% of trading days the owner is told before the open if no selection could be made.

## Assumptions

- The owner is the only user; no real money or real orders are involved at any point in the evaluation.
- The Nifty 50 is the stock universe, and the evaluation is intraday cash trading only.
- "The best stock" is chosen as set out in FR-001 and the Clarifications section. Overnight news may be incomplete, so a "news unavailable" flag is part of the record.
- The entry and close-exit prices are the open of the first 5-minute bar (09:15 IST) and the close of the last 5-minute bar (15:25 to 15:30 IST), each worsened by a stated slippage allowance (see FR-003, FR-004). NSE's own official closing price is a volume-weighted average of the last 30 minutes and can differ slightly from the last bar's close; that difference is accepted and stated here. The size of the allowance is a planning decision; it must be shown to the owner and applied identically to every trade.
- Evaluation capital is ₹20,000 virtual, in whole shares, one stock a day.
- The cost assumptions already in the system are used at first and are provisional. The owner's real brokerage plan is to be recorded later.
- The evaluation runs until at least 100 trades have completed; days with no trade are recorded and reported but do not count towards the 100. If no-trade days are rare, 100 trades is about five months; the owner's intended period is about six months, and the decision is taken once the 100th trade is reached.
- Market data comes from the broker feeds the system already uses, and the existing daily jobs and report are reused.
- Records are kept for at least 12 months after the decision (assumed).
- The optional replay of past days is out of scope for this feature.

## Work Type & Guardrails *(mandatory)*

**Work Type**: feature

**Guardrails Applied**: typescript-javascript, node, react → built-in default baseline (no project or company overrides present); profiles: observability (enabled in config); pii-gdpr, identity, cloud, mobile, sdk off (no new personal data, no new sign-in or access flow, no new hosting, no public interface); enforcement: strict.

## Non-Functional Requirements *(mandatory; mark N/A with a reason)*

- **NFR-001 Performance**: The day's selection is ready before 09:15 IST; the entry is recorded within 10 minutes of the first bar completing (09:30 IST) and the exit within 10 minutes of the 15:10 bar completing (15:25 IST); the day's result and report are available within 30 minutes of the 15:30 close; the scorecard loads in under 3 seconds.
- **NFR-002 Availability/Reliability**: A complete record (selection, entry, exit) exists on at least 98% of trading days; a failure to select is reported to the owner before the open; stored records are never lost or silently changed.
- **NFR-003 Security**: No real-order capability exists in this feature; no secrets or tokens appear in records, reports or logs; records hold only simulated trades and public market data and are readable the same way the existing Track record is (read-only), while all writing requires the owner's secret and stored records cannot be overwritten.
- **NFR-004 Accessibility**: Any new or changed screen content meets WCAG 2.2 AA, including the scorecard and its verdict states, which must not rely on colour alone.
- **NFR-005 Compatibility**: Existing screens, the existing paper trader's records and the existing daily report keep working; existing stored records remain readable.
- **NFR-006 Observability**: See the profile section below.

## Profile Requirements *(conditional: include only sections for enabled profiles)*

### Observability *(observability)*

- **What "working" means (SLI/SLO)**: (1) The share of trading days with a complete record (selection, entry, exit) is at least 98% over the evaluation; (2) the daily report is delivered on at least 98% of trading days; (3) the owner is told before the open on at least 98% of days when no selection could be made.
- **Business events worth measuring**: count of days selected; count of no-trade days by reason (data unavailable, unfillable, price above capital, holiday-adjacent); count of data gaps; count of unresolved days (close not fillable); report delivery per day; number of times costs were recalculated after real rates were recorded.
