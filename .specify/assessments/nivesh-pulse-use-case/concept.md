# Concept: A trustworthy go/no-go answer on net-of-cost intraday results

- **Slug**: nivesh-pulse-use-case
- **Created**: 2026-11-29
- **Recommended option**: B — Replay validation plus scorecard

Problem being shaped: the owner cannot yet tell whether the trading rules earn money after all costs, so they cannot decide whether to commit real capital (see `problem.md`). Every option below includes the same two comparison points: doing nothing, and simply holding the Nifty over the same days.

## Options

### Option A — Scorecard on the live paper record
- **Sketch**: Keep the paper trader running as it does today. Replace the placeholder cost rates with the owner's real broker and tax charges. Add a written go/no-go test (days, trades, net return, maximum loss, comparison with doing nothing and with the Nifty) and show a plain pass/fail scorecard on the Track record screen and in the daily email.
- **Appetite**: small (days)
- **Trade-offs**: Cheapest and fixes the most serious gap (unverified costs, no pass mark). But evidence accrues at one market day per day, and the paper trader may take only a few trades a week, so a trustworthy sample could take many months. Market conditions during that window may not be representative.
- **Rabbit holes**: Arguing over what the pass mark should be; the owner's actual cost rates being hard to pin down (discount-broker plans, changing tax rates).

### Option B — Replay validation plus scorecard
- **Sketch**: Everything in Option A, plus the ability to run the same trading rules over past market days, so the owner can see how they would have done over months in a short time. The replay uses the same rules and the same cost model as the live paper trader, so the live record and the replay can be compared and the live record keeps confirming the replay.
- **Appetite**: medium (weeks)
- **Trade-offs**: Gives usable evidence within days instead of months and lets rule changes be compared fairly. Costs more effort, and replays are easy to flatter: they can leak future information, ignore real fill quality, and tempt the owner into tuning rules until the past looks good.
- **Rabbit holes**: How much 5-minute history the broker provides, and for how long (unverified); keeping the replay free of look-ahead; modelling slippage without real fills; over-fitting to the replay period; a changing list of Nifty 50 stocks over time.

### Option C — Improve the signal first
- **Sketch**: Before judging anything, add the missing evidence the spec calls for: strength relative to the market and sector, scored news, peer fundamentals, and possibly a trained model and an LLM news reader as described in the handoff document. Then validate.
- **Appetite**: large (months)
- **Trade-offs**: Might raise the quality of the signals. But it builds more without ever measuring the current signals, adds complexity that is harder to explain, and the added evidence might not help. Validation still has to happen afterwards.
- **Rabbit holes**: Data licensing and availability for fundamentals and news; model training needing clean point-in-time data; an LLM that must never be allowed to trade or invent facts; reaching a result very late.

## Recommendation

**Option B.** It is the only option that answers the problem's central question, "do these rules earn money after costs", fast enough to be useful, while keeping the live paper record as an independent check. Option A is a sound first step inside B and should land first, because without verified costs and a written pass mark neither a live record nor a replay means anything. Option C is premature: improving signals that have not been measured is guesswork.

A useful outcome of the go-live test is also "no": if the rules do not clear the mark after real costs, the right result is to stop trading them and hold an index fund or do nothing, not to keep adding features. That outcome should be treated as a success of the process, not a failure.

## Out of Scope (for the recommended option)

- Placing real orders or touching real money.
- Any return promise, daily target marketing, or distribution of signals to other people.
- Adding new evidence sources, a trained model or an LLM news reader (Option C), until the current rules have been measured.
- Long-term portfolio research and holdings analysis.
- Leverage, derivatives, or stocks outside the Nifty 50.
- Changing the trading rules themselves, other than as an explicit, recorded experiment.

## Assumptions to Validate

- The broker's historical candle data covers enough past trading days at 5-minute resolution to judge the rules. (Unverified.)
- The owner can supply the actual brokerage and tax rates they pay, so costs can be stated as fact.
- The current live paper trader takes enough trades per week to build a sample in a reasonable time, otherwise the replay carries most of the weight.
- A replay can be run without future information leaking into decisions, using only completed bars as the live trader does.
- The owner will set the go/no-go thresholds before seeing the results, so the test cannot be bent to fit them.
- The owner is the only user for now; if other people will use it, a regulatory and data-licence track starts alongside.
