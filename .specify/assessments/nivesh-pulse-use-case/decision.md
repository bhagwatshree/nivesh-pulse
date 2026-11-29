# Decision: Six-month paper evaluation of one-stock-a-day intraday trading, net of costs

- **Slug**: nivesh-pulse-use-case
- **Decided**: 2026-11-29 (third decision, after the owner settled the rule, the times and the cost deferral)
- **Verdict**: go
- **Artifacts reviewed**: research.md | problem.md (with the owner's decisions) | concept.md (intake.md does not exist)

## Scorecard

| Criterion | Rating | Justification |
|-----------|--------|---------------|
| Problem validity | strong | Real (about 71% of individual intraday traders lose money per press coverage of SEBI's study) and now clearly scoped: one owner, no real money, at least 100 trading days, then a decision on whether the trend is genuine. |
| Evidence strength | adequate | The scope and the pass mark are now set by the owner. The cost model is mostly corroborated (STT matches) and Upstox minute data goes back to January 2022. What remains unmeasured (real brokerage, typical morning price behaviour) is exactly what the evaluation will measure, and the cost figures will be labelled provisional until the owner's real rates are recorded. |
| Value vs. inaction | strong | A hundred-plus days of recorded paper trades at zero capital risk, against trading ₹20,000 on unmeasured rules or never trading. |
| Feasibility / appetite | adequate | This is Option A in concept.md (a live paper record with a scorecard), a small to medium job. The mock trader, daily report and Track record screen already exist; the new part is a simpler one-stock-a-day rule with 09:15 entry and 15:30 exit. |
| Strategic fit | unknown | The constitution is still the unfilled template, so there are no project principles to check against. The README's boundary (paper only, no return promises) matches the plan. |
| Risk posture | adequate | The biggest risk, a 3%-a-day target, was withdrawn and replaced by an agreed pass mark. Remaining risks are identified with mitigations: look-ahead in choosing "the best stock" (default proposed: use only data known before the open), provisional cost rates (labelled), and fill realism at the open and the close. |

## Verdict & Rationale

**Go.** The problem is real and scoped, the owner has set a measurable pass mark, the unrealistic 3%-a-day target is gone, and the remaining unknowns are details the specification can carry as defaults or the evaluation itself will measure. Evidence strength is adequate, which is the bar for a go.

One point to note: concept.md recommended Option B (replaying past days) to get evidence faster. The owner has chosen to run the live evaluation for at least 100 days, which is Option A. That is a valid choice and is simpler. The replay stays available as an optional later addition and is not part of this specification.

## If go — Handoff to `/speckit-specify`

- **Problem**: A retail investor with a small account (₹20,000 if it ever goes live) cannot tell whether a simple intraday rule earns money after brokerage, taxes and charges, and needs a trustworthy paper record before deciding to commit real capital.
- **Chosen approach**: Option A. For at least 100 trading days, run the owner's rule on paper only: choose one best Nifty 50 stock each morning, buy it at the 09:15 IST open and sell it at the 15:30 IST close, recording each day as an intraday transaction net of costs. Produce a scorecard on the Track record screen and in the daily report that applies the pass mark below. The optional replay of past days (Option B) is out of scope for now.
- **In scope**:
  - the one-stock-a-day rule with 09:15 entry and 15:30 exit, closed every day;
  - recording every selection, with the information it was based on, and every fill and cost breakdown;
  - cost rates from the code, labelled provisional until the owner's real brokerage plan is recorded;
  - the scorecard against the pass mark and against holding the Nifty;
  - a check that the daily scan and report complete on every trading day.
- **Out of scope**: real orders or real money; any return promise or a 3%-a-day target; other users; selling signals; leverage and derivatives; long-term portfolio research; new evidence sources, a trained model or an LLM news reader; the optional historical replay.
- **Success metrics (pass mark, set by the owner)**: after at least 100 trading days, net profit after real costs is positive; the worst single day loses at most 1% of capital; peak-to-trough loss is at most 5%; and the result beats simply holding the Nifty over the same days. The 3% net-of-costs bar stays a per-position reporting figure and is not an exit rule or a daily target.
- **Carried-forward open questions** (these fit as at most three clarification markers in the specification):
  - [NEEDS CLARIFICATION: How is "the best stock" chosen at 09:15? Default: rank the Nifty 50 each morning using only the previous day's completed data and the existing technical score, and record the ranking. It must not use prices from the day being traded.]
  - [NEEDS CLARIFICATION: Brokerage plan and exchange charges actually paid. Deferred by the owner; results stay provisional until recorded.]
  - [NEEDS CLARIFICATION: Whether the Nifty 50 intraday cash scope and the exclusion of portfolio research stand. Assumed so for now.]
- **Points for the specification to handle** (not decisions made here): fills at the open and the close are more volatile and less predictable than mid-day, so the cost and slippage assumptions need a stated treatment; the existing paper trader enters between 09:30 and 14:30 and squares off at 15:15, so the new rule is a separate book and should not change the existing one; the evaluation clock (day count, holidays, gaps in the data) needs a defined rule.
