# Problem Definition: Know whether intraday trading rules earn money after costs, before risking capital

- **Slug**: nivesh-pulse-use-case
- **Created**: 2026-11-29 (revised after research and after the owner's answers, same day)
- **Inputs used**: research.md | owner's answers (inline notes in the earlier version, plus chat). intake.md does not exist. Also grounded in the repository (README, docs, `src/engine/`, workflows).

## Problem Statement

A retail investor in India with a small trading account (about ₹10,000 to ₹50,000) wants to profit from short-term Nifty 50 moves but cannot tell whether any rule set earns money once brokerage, taxes, exchange charges and slippage are paid. Most individual intraday traders lose money (about 71% in FY23 per press coverage of a SEBI study), so trading by feel is likely to cost real capital. The owner has chosen to find out with **no real money**: a mocked, recorded intraday trading record for about six months (at least 100 trading days), then a decision on whether the trend is genuine. What is still missing is a written pass mark, verified cost rates, and a record that can be trusted to hold enough trades.

## Affected Users & Stakeholders

- **Users**
  - **The owner / sole maintainer**: a retail trader running this on their own account. Confirmed by the owner: **own use only, analysis and reporting only, no real money** for the evaluation period. Capital to deploy afterwards, if the result supports it: ₹20,000.
- **Stakeholders**
  - **The owner**: decides when the evidence is good enough and bears any later losses.
  - **SEBI and counsel, broker and data providers**: relevant only if users beyond the owner are ever added or if data or signals are shared. Not in play while this is own use.

## Goals

- Give the owner an honest, repeatable measurement of **net profit after all real costs** for a defined set of trading rules.
- Record every mocked day as an intraday transaction set, opened and closed within the same day, so the record is comparable to real trading.
- Make sure the record collects enough trades (at least 100 trading days) to be meaningful.
- Reach a pre-agreed go or no-go decision on committing real capital after the evaluation, based on the measurement and not on feel. "No-go" is an acceptable and valuable result.
- Keep every result explainable and traceable to its data, rule and cost breakdown.
- Remove the need to watch the market continuously.

## Non-Goals

- Real orders or real money during the evaluation.
- Guaranteeing, promising or marketing any return, daily target or accuracy rate. A 3%-a-day outcome is **not** a goal or a pass mark (see below).
- Other users, selling signals, or personalised advice.
- Leveraged or derivatives trading.
- Long-term portfolio management. `[NEEDS CLARIFICATION: confirm it is out of scope; the Research view hints at interest]`

## What the owner has decided

- **Evaluation**: mocked trades only, recorded as intraday transactions, every position closed the same day, for at least 100 trading days, then a decision on whether the trend is genuine.
- **What a mocked trade is** (owner's description): pick the best stock, buy it in the morning, sell it by the end of the day, repeat daily and watch the trend over the next 100 days.
- **Rule under test**: the owner's own simple rule (one best stock per day), not the existing multi-position trader.
- **Times**: buy at the market open, 09:15 IST; sell at the close, 15:30 IST.
- **Costs for now**: the trades are mocked, so the owner is not checking their real brokerage plan yet. The cost rates already in the code are used and every result is labelled **provisional** until the real rates are recorded.
- **Per-trade bar**: keep the 3% net-of-costs bar **per position**, as the paper trader works today. It is not a daily target.
- **Pass mark** (accepted default): after at least 100 trading days, net profit after real costs is positive; the worst single day loses at most 1% of capital; peak-to-trough loss is at most 5%; and the result beats simply holding the Nifty over the same days.
- **Capital if it goes live**: ₹20,000.

## Success Metrics

- **Net result after costs** over the evaluation period, in rupees and as a percentage of capital (pass mark: positive). Baseline: unknown; the cost model matches published STT but its exchange-charge and brokerage inputs are unverified (research.md).
- **Sample size**: at least 100 trading days and the trades they produce. Baseline: the number of trades so far is unknown. If the rule is "one best stock per day", about 100 trades are expected; the existing trader's filter may accept fewer (research.md, inferred, not measured).
- **Worst loss**: worst single day no more than 1% of capital; peak-to-trough loss no more than 5%. Baseline: the code's limits are 1% per day and 0.35% per setup, with no result reported against them.
- **Versus alternatives**: the result compared with holding the Nifty over the same days. Baseline: not measured.
- **Trust in the numbers** (qualitative): any day's result can be traced to the data, rule and cost breakdown used.
- **Coverage**: the market scan and daily report complete on every trading day. Baseline: no tracked failure rate.

## Cost of Inaction

The owner either trades ₹20,000 on rules never shown to earn after costs, and probably loses some of it, or never trades and gets no benefit. Without a defined test, a paper record can keep growing and never lead to a decision. Evidence on frequent traders (80% lose money above 500 trades a year, research.md) suggests that guessing is expensive.

## Open Questions

- [NEEDS CLARIFICATION: How is "the best stock" chosen at 09:15? It can only use what is known before the open (previous day's data, overnight news), because picking it with the day's prices would look at the future and make the results meaningless. Proposed default: rank the Nifty 50 each morning using only the previous day's completed data with the existing technical score, and record the ranking.]
- [NEEDS CLARIFICATION: What brokerage plan and exchange charges do you actually pay? Deferred by the owner; results stay provisional until recorded.]
- [NEEDS CLARIFICATION: Is Nifty 50 intraday cash trading the right scope, or should swing trades or longer holdings be included? Assumed Nifty 50 intraday for now.]
- [NEEDS CLARIFICATION: Is long-term portfolio research out of scope? Assumed out of scope for now.]
