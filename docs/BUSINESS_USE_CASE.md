# Business use case: NiveshPulse

Status: derived from the repository (code, README, specs, commit history, scheduled jobs). Items marked **[Confirm]** are inferences the owner should confirm or correct; they are collected in section 10.

## 1. Purpose in one paragraph

NiveshPulse is a decision-support tool for an Indian retail investor trading cash equities (Nifty 50 stocks) intraday with a small capital (default ₹10,000). Every five minutes during market hours it scans the Nifty 50, scores each stock on technical and contextual evidence, and says **BUY, WAIT / NO TRADE or EXIT**. When it says BUY it also says how many whole shares to buy, where the protective stop and the exit zone are, and what the trade would cost. It runs a **paper (mock) trader** on those same signals and emails a daily report, so the owner can find out, with evidence and *before risking real money*, whether the rules earn money **after brokerage, taxes and slippage**.

The product's real deliverable is therefore a trustworthy answer to one question: *does this signal logic make money net of costs, and how much can I safely risk on it?*

## 2. Problem being solved

| Problem | How the app addresses it |
|---|---|
| Small-account intraday trading is dominated by costs and emotion. SEBI's own study found about 7 in 10 individual intraday cash traders lose money (cited in the README). | Every trade is checked for **net-of-cost** profit before it is opened; trades that cannot clear costs are rejected. |
| No time to watch 50 stocks every five minutes. | A scheduled scan does it and publishes a shortlist. |
| Not knowing how many shares to buy, or where to exit. | Whole-share sizing from a fixed risk rule, with explicit stop, exit zone and risk/reward. |
| Over-trading and over-risking after losses. | Hard limits: max 3 positions, 40% of capital per stock, 0.35% risk per setup, 1% daily loss budget, no leverage, no averaging down. A **no-trade** outcome is a first-class result. |
| Signals that look good but were never tested honestly. | Paper trader uses completed bars only, fills at the *next* bar's open, assumes the stop is hit first when a bar touches both, and records the full cost breakdown. |
| Stale or missing data producing false confidence. | Signals expire after five minutes, show their data timestamp, and are suppressed on stale data or failed gates; missing evidence blocks a trade rather than being assumed neutral. |

## 3. Who it is for

- **Primary user (today): the owner**, a single retail investor/trader in India running their own research. The daily report goes to the owner's email, the broker token is the owner's, and the repo has one maintainer. **[Confirm]**
- **Possible later audiences (not built):** a small closed beta of testers, each using their own Upstox connection; and, only after legal and data-licence work, a public or paid product. The README explicitly gates that second step on securities-law advice.

## 4. Business goal and what "success" means

1. **Validate before risking money.** Run the paper trader for months and review the cumulative **net** result in the *Track record* screen. A positive, cost-adjusted record over a meaningful number of trades is the go/no-go evidence for trading real capital. The threshold is now agreed: see section 9.
2. **Keep losses bounded.** No day should lose more than the 1% daily budget; no position more than 0.35% of capital at its stop.
3. **Make every decision explainable and reviewable.** Each signal lists supporting and opposing evidence, the gates it passed or failed, and is written to a journal/audit trail.
4. **Do not overclaim.** The README forbids marketing around a daily percentage target, accuracy rate or guaranteed returns.

Note the paper trader's configured bar: a trade is only taken if its target is worth **3% net of all costs on the position value** (`netTargetPct`), reachable within about 6 ATRs, entered between 09:30 and 14:30 IST, and squared off by 15:15 IST. That 3% bar applies to the older paper trader only; the six-month evaluation uses its own pass mark (section 9).

## 5. Core business use cases

| # | Use case | Who/what triggers it | Outcome |
|---|---|---|---|
| UC1 | **Morning login check** | Scheduled ~09:27 IST on weekdays | Emails the owner if no broker (Upstox/Groww) token is stored today, so the day's data does not silently fail. |
| UC2 | **Market scan** | Scheduled every 5 minutes through market hours | Pulls candles, computes indicators (EMA, VWAP, RSI, ATR, volume z-score), corporate actions and news for the Nifty 50; publishes a ranked shortlist (BUY / WATCH / AVOID). |
| UC3 | **See today's signals** | Owner opens the app | Live quotes and the shortlist, with a BUY/WAIT/EXIT state, entry band, stop, exit zone, risk/reward and invalidation per stock. |
| UC4 | **Size a trade** | Owner enters capital (₹10k, 20k, 50k, custom) | Whole-share allocation under the risk and cash limits, with the unallocated remainder shown. |
| UC5 | **Paper-trade** | The scan feeds the mock trader every tick | Opens and closes simulated positions with full cost accounting; squares off by 15:15 IST. |
| UC6 | **Daily report** | Scheduled ~15:47 IST on weekdays | Closes anything left open, archives the day into multi-month history and emails the net result. |
| UC7 | **Review the track record** | Owner opens *Track record* | Cumulative and per-day net performance of the paper book. |
| UC8 | **Research a stock or holding** | Owner opens *Research* | Public ratios vs sector, balance sheet, profile and seven-day news, served by the proxy without exposing the broker token. |
| UC9 | **Get alerted** | A watched signal fires or is invalidated | Notification with shadow P&L for the alert. |
| UC10 | **Keep a journal** | Every order review, fill, expiry or cancellation | Time-stamped audit trail. |

## 6. How it works (business view)

```text
Broker market data (Upstox, Groww as automatic fallback) + corporate actions + news
   -> scheduled scan (GitHub Actions, 5-minute cadence in market hours)
   -> technical evidence score + hard gates + risk-based sizing
   -> BUY / WAIT / EXIT decision (deterministic and auditable)
   -> app screens, paper trader, daily email report
```

Design principle (from the model-training handoff): the **deterministic engine stays authoritative**. A future trained model and an LLM news analyst may supply bounded *inputs*, but they may never place orders, size positions, bypass a failed gate or invent facts.

## 7. Scope boundaries

In scope today: signals, sizing, paper trading, reporting, research views, alerts, journal.

Out of scope by design: real order execution, custody of funds or broker credentials beyond the owner's own token, leverage, personalised advice, any guaranteed-return claim. Execution against a real broker is a possible future step and would need its own spec, controls and a kill switch.

## 8. Constraints, risks and dependencies

| Area | Constraint or risk |
|---|---|
| Regulation | Distributing signals to others can fall under SEBI research-analyst/adviser rules. Obtain Indian securities counsel before any public or paid beta (README). |
| Data licensing | A personal Upstox connection is not a licence to redistribute data or derived signals. A public product needs an enterprise market-data contract (TrueData, Global Datafeeds or NSE). |
| Costs vs capital | At ₹10k, brokerage, STT, exchange charges and slippage consume a large share of a small gain; this is why net-of-cost gating exists. |
| Data availability | NSE's site is unreachable from GitHub Actions runners, so data comes from the broker APIs. The broker token is refreshed manually each day, so the morning check exists. |
| Model risk | Rule-based technical scoring has no proof of edge until the paper record shows it. |
| Operational | Scheduled jobs depend on GitHub Actions, a Cloudflare Worker and KV, and an email provider; each outbound call now has a time limit and validated responses (spec 002). |

## 9. The agreed evaluation (spec 003)

The owner has agreed how the "validate before risking money" goal is tested. Full detail: [docs/EVALUATION.md](EVALUATION.md).

- **Rule:** one stock a day. Rank the Nifty 50 after the close with the existing technical score; before the open, skip any stock with negative news in the last 24 hours; buy at the 09:15 open, sell at the close or at a **2% stop**, using at most **40% of capital**, in whole shares.
- **Scale:** virtual capital of ₹20,000, at least **100 completed trades** (about six months).
- **Pass mark (all must hold):** net result above zero after costs; worst single day no worse than 1% of capital; peak-to-trough fall no worse than 5% of capital; and a better result than following the Nifty 50 index over the same hours.
- **Costs:** a slippage allowance of 10 bps on each fill plus the existing cost model. Results are labelled provisional until the owner records the rates they really pay.
- **Audience:** the owner only. No real orders.

This replaces the earlier open questions about the go-live test, the 3%-per-trade target, and the capital to deploy. The 3% net target belongs to the older multi-position paper trader, which keeps running unchanged.

## 10. Open questions for the owner

1. Is this for **your own trading only**, or do you intend to offer it to other people (free, closed beta, paid)? That decides the legal and data-licence work. (For now: owner only.)
2. Should the system ever **place real orders**, or stay advisory with manual execution?
3. Is the **Nifty 50 intraday cash** universe correct, or should it cover other segments (swing trades, mid caps, long-term holdings)? The Research view and the stored holdings suggest some long-term interest.
4. What loss per day or month would make you stop once real money is at stake?
5. Should the LLM/trained-model work in the handoff document go ahead, and what would "better" mean (higher net return, fewer false BUYs, better explanations)?

## 11. Where this was derived from

| Source | What it told us |
|---|---|
| `README.md` | Product boundary, risk limits, sizing formula, production architecture, regulatory cautions (note: its "all data is synthetic" line is out of date, the app now runs on live broker data). |
| `docs/DATA_AND_DECISION_SPEC.md` | Data sources, evidence and freshness contract, decision logic. |
| `docs/LLM_AND_MODEL_TRAINING_HANDOFF.md` | Intended role of a trained model and an LLM, and the rule that the deterministic engine stays in charge. |
| `src/engine/paperTrader.ts`, `policy.ts` | The actual risk limits, the net-of-cost trade filter and the intraday schedule. |
| `.github/workflows/*.yml`, `scripts/` | The scheduled scan, morning check and daily report. |
| Git history | The path from a synthetic demo to live signals, a screener, a paper trader and a daily report. |
