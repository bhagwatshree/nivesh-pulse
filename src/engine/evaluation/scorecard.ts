// The scorecard (spec 003, contracts/settlement-and-scorecard.md "Scorecard"). Pure and never stored:
// it is recomputed from the day records, the policy entries and the rate sets every time.
//
// Rates: every trade's costs are recomputed from its stored fills under the rate set the latest policy
// entry names (FR-012), so recording real rates later changes every figure at once and the screen can
// say so. Capital and the loss limits come from the entry in force on each day. If the named rate set is
// unknown to this build, the stored costs are used and the result is labelled provisional.

import type { DayRecord, PolicyEntry } from '../../lib/evaluationSchemas'
import { RATE_SETS, costRatesFor, getRateSet, isProvisional, policyInForce, type CostRateSet } from './policy'
import { tradeCosts } from './settle'

export type CriterionStatus = 'met' | 'not_yet' | 'failed'
export type Verdict = 'pass' | 'not_yet' | 'fail'
export type CriterionId = 'trades' | 'net' | 'worst_day' | 'drawdown' | 'index'

export interface Criterion {
  id: CriterionId
  status: CriterionStatus
}

export interface Scorecard {
  tradesCompleted: number
  minTrades: number
  remainingTrades: number
  /** Trade and no-trade days; closed days are not counted. */
  daysRecorded: number
  closedDays: number
  /** Records dated before the first policy entry (the shadow run): shown elsewhere, never counted. */
  shadowDaysExcluded: number
  noTradeByReason: Record<string, number>
  capital: number
  net: { amount: number; fraction: number }
  worstDay: { date: string; amount: number; fraction: number } | null
  drawdown: { amount: number; fraction: number }
  index: { comparison: number; fraction: number }
  criteria: Criterion[]
  verdict: Verdict
  provisional: boolean
  policyChanged: boolean
}

export interface ScorecardInput {
  days: readonly DayRecord[]
  policy: readonly PolicyEntry[]
  rateSets?: readonly CostRateSet[]
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function buildScorecard(input: ScorecardInput): Scorecard {
  const sets = input.rateSets ?? RATE_SETS
  const latest = policyInForce(input.policy, '9999-12-31')
  const rated = getRateSet(latest.rateSetId, sets) ? costRatesFor(latest, sets) : null

  // The evaluation clock: once a policy entry exists, days before the earliest one are the shadow run and
  // are not counted. Before any entry exists nothing is excluded, so the shadow run can be watched.
  const start = input.policy.reduce<string | undefined>(
    (best, p) => (best === undefined || p.effectiveFrom < best ? p.effectiveFrom : best),
    undefined,
  )
  const counted = start === undefined ? input.days : input.days.filter((d) => d.date >= start)
  const shadowDaysExcluded = input.days.length - counted.length
  const days = [...counted].sort((a, b) => a.date.localeCompare(b.date))
  const noTradeByReason: Record<string, number> = {}
  let closedDays = 0
  let noTradeDays = 0
  let trades = 0
  let cumulative = 0
  let peak = 0
  let indexComparison = 0
  let worst: Scorecard['worstDay'] = null
  let worstBreached = false
  let drawdown = { amount: 0, fraction: 0 }
  let drawdownBreached = false

  for (const day of days) {
    if (day.kind === 'closed') {
      closedDays++
      continue
    }
    if (day.kind === 'no_trade' || !day.trade) {
      noTradeDays++
      const reason = day.reason ?? 'unknown'
      noTradeByReason[reason] = (noTradeByReason[reason] ?? 0) + 1
      continue
    }

    const p = policyInForce(input.policy, day.date)
    const t = day.trade
    const costs = rated ? tradeCosts(t.entryPrice, t.exitPrice, t.quantity, rated) : t.costs
    const net = round2(t.gross - costs.total)
    trades++
    cumulative = round2(cumulative + net)

    if (net < 0) {
      const fraction = -net / p.capital
      if (fraction > p.maxDayLossFraction) worstBreached = true
      if (worst === null || net < worst.amount) worst = { date: day.date, amount: net, fraction }
    }

    peak = Math.max(peak, cumulative)
    const fall = round2(peak - cumulative)
    const fallFraction = fall / p.capital
    if (fallFraction > p.maxDrawdownFraction) drawdownBreached = true
    if (fall > drawdown.amount) drawdown = { amount: fall, fraction: fallFraction }

    if (day.index) indexComparison += (day.index.close / day.index.open - 1) * (t.quantity * t.entryPrice)
  }

  const enough = trades >= latest.minTrades
  const comparison = round2(indexComparison)
  const criteria: Criterion[] = [
    { id: 'trades', status: enough ? 'met' : 'not_yet' },
    { id: 'net', status: !enough ? 'not_yet' : cumulative > 0 ? 'met' : 'failed' },
    { id: 'worst_day', status: worstBreached ? 'failed' : enough ? 'met' : 'not_yet' },
    { id: 'drawdown', status: drawdownBreached ? 'failed' : enough ? 'met' : 'not_yet' },
    { id: 'index', status: !enough ? 'not_yet' : cumulative > comparison ? 'met' : 'failed' },
  ]
  const verdict: Verdict = criteria.some((c) => c.status === 'failed')
    ? 'fail'
    : criteria.every((c) => c.status === 'met')
      ? 'pass'
      : 'not_yet'

  return {
    tradesCompleted: trades,
    minTrades: latest.minTrades,
    remainingTrades: Math.max(0, latest.minTrades - trades),
    daysRecorded: trades + noTradeDays,
    closedDays,
    shadowDaysExcluded,
    noTradeByReason,
    capital: latest.capital,
    net: { amount: cumulative, fraction: cumulative / latest.capital },
    worstDay: worst,
    drawdown,
    index: { comparison, fraction: comparison / latest.capital },
    criteria,
    verdict,
    provisional: rated ? isProvisional(latest.rateSetId, sets) : true,
    policyChanged: input.policy.length > 1,
  }
}
