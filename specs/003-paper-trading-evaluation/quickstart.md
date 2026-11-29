# Quickstart: validating the evaluation

How to prove the feature works, from the unit rules up to a real day. Commands run from the repository root; on Windows run `vitest` from PowerShell (see `docs/GUARDRAILS.md`).

## Prerequisites

- `nvm use` (Node from `.nvmrc`), `npm ci`, and `npm ci --prefix server/upstox-proxy`.
- For the live steps only: the shared secret (`SCAN_SHARED_SECRET`), a stored broker session for the day, and the email provider key. None of these is needed for steps 1 to 3.

## 1. Rules with fixtures (no network)

```text
npx vitest run src/engine/evaluation src/lib/evaluationSchemas
```

Expected: ranking is deterministic and ties resolve as recorded; news skip walks down the ranking; every settlement case in `contracts/settlement-and-scorecard.md` passes (normal close, stop hit, gap through the stop, price above allocation, unfillable close, closed day); the scorecard matches hand-computed values for a prepared 100-trade fixture, including `not_yet`, `pass` and each `failed` case. Covers spec User Stories 1 to 3 and 5.

## 2. Proxy rules (no network)

```text
npx vitest run server/upstox-proxy/src/evaluation
```

Expected: a second write for the same kind and date returns 409 and leaves the first record; a bad body returns 400 with paths only; no secret appears in any response or log; the public report skips an invalid stored record. Covers FR-002, SC-002 and the access rules.

## 3. A day end to end, dry run

```text
npm run eval:rank   -- --dry-run --date 2026-12-01
npm run eval:select -- --dry-run --date 2026-12-02
npm run eval:settle -- --dry-run --date 2026-12-02
```

Dry run reads fixture candles from `scripts/fixtures/evaluation/` and prints the records instead of storing them. `--date` is the trading day for `select` and `settle`, and the day whose data is used for `rank` (so `--date 2026-12-01` ranks for 2026-12-02). The demo news is dated 2026-12-02, so use that day for `select` to see a skip. Expected: one ranking, one selection dated before the open, one day record with entry at the first bar, exit by stop or close, and `gross − costs = net`.

## 4. Live check against the real services

1. After the close on a trading day, trigger the rank workflow manually. Expect a stored ranking for the next trading day.
2. Next morning before 09:15, trigger the select workflow. Expect a selection with `generatedAt` before the open. With the login not yet done, expect `newsUnavailable: true`.
3. After the close, run the daily report workflow. Expect the day record, then the report email with the trade (or the no-trade reason), the running net result and the completed-trade count.
4. Open the Track record screen. Expect the scorecard with per-criterion status and a "provisional" label.

## 5. Failure and boundary checks

- Remove the stored ranking and the session, run select: expect `status: none` and the owner email before 09:15 (SC-008).
- Make the select step fail (for example with a wrong secret): expect the failure step to send the "selection did not complete" notice before 09:15.
- Run settle for a weekday with no market data (a holiday): expect a `closed` record that does not count. A weekend date has no record at all.
- Add a verified cost rate set and re-open the scorecard: expect every earlier day recomputed and the provisional label gone (SC-006).
- Confirm the existing paper trader's keys and report section are unchanged (SC-007).

## Expected observability

Structured log lines in the job output: `evaluation.ranked`, `evaluation.selected`, `evaluation.no_selection`, `evaluation.news_unavailable`, `evaluation.settled`, `evaluation.closed_day`, `evaluation.costs_recalculated`. None contains a token, a headline body or a price list.
