# Idea Research: Know whether intraday trading rules earn money after costs

- **Slug**: nivesh-pulse-use-case
- **Created**: 2026-11-29
- **Evidence confidence (overall)**: medium. The problem and the cost model are now backed by sources. Two facts the recommended option depends on are still unverified (the 5-minute history limit and the real paper-trade frequency).

How this was gathered: the repository was read directly (code, workflows, docs) and three web searches were run. No web pages were opened or fetched, so no URL policy decisions were needed. Search results are third-party text and are treated as data, and the figures from press coverage are not checked against the primary documents.

## Users & Demand

- The only identified user is the owner: one maintainer, a daily report emailed to their own address, and the broker token and keys are theirs. — [source: repo: `scripts/send-daily-report.ts`, `README.md`] (confidence: high that the owner is the current user; ASSUMPTION that no one else is waiting for this)
- Nothing in the repo shows other users, requests or demand. — [ASSUMPTION; no source] (confidence: low)
- The demand signal that does exist is observed behaviour: the project went from a synthetic demo to live signals, a screener, a mock trader with costs, a daily report and a morning login check, which is steady investment in the idea of testing trades honestly. — [source: git history] (confidence: medium)

## Prior Art

- **Internal.** The mock trader is the existing attempt at the same goal. It fills on the next bar's open, assumes the stop is hit first when both are touched, and records a cost breakdown for every trade. A guardrails baseline (spec 002) and a decision-engine spec (`docs/DATA_AND_DECISION_SPEC.md`) exist, and a handoff note covers adding a trained model and an LLM. No replay or backtest exists in the repo. — [source: repo: `src/engine/paperTrader.ts`, `docs/`] (confidence: high)
- **External.** Upstox itself documents a backtesting resource, which suggests replaying history against its data is an expected use of the API. — [source: https://upstox.com/developer/api-documentation/backtesting (host: upstox.com, not fetched; seen in search results only)] (confidence: low)

## Market & Context

- A SEBI study of FY23 found about 71% of individual intraday equity-cash traders had a net loss, up from 65% in FY19. Loss-makers averaged ₹5,371. Under-30 traders lost money at 76% and traders with more than 500 trades a year at 80%. Figures are from press coverage of the study, not from the study document. — [source: https://www.taxscan.in/7-out-of-10-individual-intraday-traders-in-equity-cash-segment-make-losses-says-sebi/422657 (host: taxscan.in, search snippet only); https://theprint.in/economy/71-of-intraday-traders-incur-losses-finds-sebi-report-impact-higher-among-young-small-traders/2192598 (host: theprint.in, search snippet only)] (confidence: medium)
- Costs matter a lot: loss-makers paid an extra 57% of their losses in costs, while profit-makers paid 19% of their profits. — [source: https://www.business-standard.com/markets/news/7-in-10-intraday-traders-in-equity-cash-suffered-losses-in-fy23-sebi-study-124072400975_1.html (host: business-standard.com, search snippet only)] (confidence: medium)
- The alternative the owner has today is trading by feel, or not trading. A cheap comparison for any rule set is simply holding the Nifty. — [ASSUMPTION] (confidence: medium)

## Data & Constraints

- **Costs in the code.** The intraday STT rate in the code (0.025% on the sell side, `sttSellPct 0.00025`) matches what Zerodha and other sources list for 2026. The exchange transaction charge in the code (0.00297%) is a little below the figures quoted by brokers, which range from about 0.00307% to 0.00325%, and brokerage and the exchange charge vary by broker. The file still labels its rates unverified. — [source: repo: `src/engine/costs.ts`; https://support.zerodha.com/category/trading-and-markets/trading-faqs/articles/how-is-the-securities-transaction-tax-stt-calculated (host: support.zerodha.com, search snippet only)] (confidence: medium)
- **History available.** Upstox says minute data goes back to January 2022 and daily data to January 2000, with a separate endpoint for the current day. The per-request date limit for 5-minute candles was not confirmed; the API returns error UDAPI1148 for ranges outside the limit, and forum posts report errors on year-long requests. — [source: https://upstox.com/developer/api-documentation/v3/get-historical-candle-data (host: upstox.com, search snippet only); https://community.upstox.com/t/historical-data-v3-gives-error/9493 (host: community.upstox.com, search snippet only)] (confidence: medium for the start date, low for the limit)
- **Paper trade frequency.** Cannot be read from this machine: the paper ledger is in the proxy's KV storage and needs the shared secret. The number of trades taken so far is unknown. — [gap]
- **What the trade filter requires (from the code).** A trade is taken only if reaching a net profit of 3% of the position (after all costs) needs a move of no more than 6 five-minute ATRs. With the code's cost rates the needed gross move is roughly 3.3% of the entry price. That means the average 5-minute true range would have to be about 0.55% of the price or more. For large Nifty 50 stocks a typical 5-minute range is likely well below that (ASSUMPTION, not measured), so the trader may accept very few trades. — [source: repo: `planEntry` and `targetForNetPct` in `src/engine/paperTrader.ts`, policy defaults; arithmetic is mine] (confidence: medium on the rule, low on how often it triggers)
- **Position sizing at the default capital.** With stop distance at least 1/1.5 of the target distance (about 2.2% of price) and a 0.35% risk limit, a ₹10,000 account can risk about ₹35 per trade, which sizes to only a share or so. — [source: repo: same function; arithmetic is mine] (confidence: medium)
- **Rules for others.** Distributing signals to other people can fall under SEBI research-analyst rules, and a personal broker connection is not a licence to redistribute data. — [source: `README.md`, which cites SEBI and NSE documents] (confidence: medium; not independently checked)

## Evidence Against the Idea

- Most individual intraday traders lose money, and very frequent traders do worst, so a tool that encourages frequent trading works against the evidence. — [source: SEBI study as reported above] (confidence: medium)
- Even a correct net-of-cost rule at ₹10,000 produces very small rupee amounts per trade, so the whole effort may not be worth it financially at that capital. — [source: arithmetic from the code defaults] (confidence: medium)
- The current trade filter (3% net within 6 ATRs) may reject almost everything, which would make the live paper record almost empty and the result meaningless. — [inference from the code; not measured] (confidence: low to medium)
- A replay over history can look better than reality: future information can leak, fills and slippage are modelled rather than observed, and rules can be tuned to the past. — [ASSUMPTION based on common practice, no source in this review] (confidence: medium)
- There is no evidence of anyone other than the owner wanting this. — [ASSUMPTION] (confidence: low)

## Gaps & Open Questions

- [NEEDS CLARIFICATION: Per-request date limit for 5-minute historical candles; read the minutes row of the interval and range table on the official Historical Candle Data V3 page.]
- [NEEDS CLARIFICATION: How many trades has the paper trader actually taken? Needs the stored ledger (requires the proxy secret) or the daily report emails.]
- [NEEDS CLARIFICATION: Typical 5-minute ATR as a percent of price for the Nifty 50 names, to see how often the 3% net target is reachable.]
- [NEEDS CLARIFICATION: The owner's actual brokerage plan, to replace the placeholder brokerage and exchange-charge assumptions.]
- [NEEDS CLARIFICATION: Whether the SEBI figures are used as quoted; confirm against the SEBI study document.]

## Sources

- https://www.taxscan.in/7-out-of-10-individual-intraday-traders-in-equity-cash-segment-make-losses-says-sebi/422657 (host: taxscan.in, policy: search snippet only, not fetched)
- https://theprint.in/economy/71-of-intraday-traders-incur-losses-finds-sebi-report-impact-higher-among-young-small-traders/2192598 (host: theprint.in, policy: search snippet only, not fetched)
- https://www.business-standard.com/markets/news/7-in-10-intraday-traders-in-equity-cash-suffered-losses-in-fy23-sebi-study-124072400975_1.html (host: business-standard.com, policy: search snippet only, not fetched)
- https://upstox.com/developer/api-documentation/v3/get-historical-candle-data (host: upstox.com, policy: search snippet only, not fetched)
- https://upstox.com/developer/api-documentation/backtesting (host: upstox.com, policy: search snippet only, not fetched)
- https://community.upstox.com/t/historical-data-v3-gives-error/9493 (host: community.upstox.com, policy: search snippet only, not fetched)
- https://support.zerodha.com/category/trading-and-markets/trading-faqs/articles/how-is-the-securities-transaction-tax-stt-calculated (host: support.zerodha.com, policy: search snippet only, not fetched)
- Repository files: `src/engine/costs.ts`, `src/engine/paperTrader.ts`, `README.md`, `docs/DATA_AND_DECISION_SPEC.md`, `scripts/run-screener-scan.ts`
