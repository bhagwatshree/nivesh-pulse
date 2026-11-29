// Day-detail view model (spec 003, FR-016, SC-006). Pure: turns the stored records for one date into
// what the screen shows, so the component only draws it.
//
// For a trade it carries two cost breakdowns side by side: the one first reported at settlement, and the
// one recomputed from the stored fills under the rate set the policy names now. After the owner records
// real rates, both stay visible and nothing first reported is lost.

import type { DayRecord, PolicyEntry, Ranking, Selection, Trade } from '../../lib/evaluationSchemas'
import { isProvisional, policyInForce, costRatesFor, RATE_SETS, type CostRateSet } from './policy'
import { tradeCosts } from './settle'

export interface LabeledCosts {
  costs: Trade['costs']
  rateSetId: string
  /** True while the rate set is unverified; the screen must say so. */
  provisional: boolean
  net: number
}

export type DayStatus = 'trade' | 'no_trade' | 'closed' | 'selected' | 'no_selection' | 'ranked' | 'unknown'

export interface DayDetail {
  date: string
  status: DayStatus
  /** Plain words for the status, so nothing depends on colour. */
  statusText: string
  noTradeReason?: string
  ranking: {
    basedOnDate: string
    generatedAt: string
    tiebreak: string
    entries: Ranking['entries']
  } | null
  selection: {
    status: Selection['status']
    symbol?: string
    rank?: number
    generatedAt: string
    newsUnavailable: boolean
    skipped: NonNullable<Selection['skipped']>
    reason?: string
  } | null
  trade: {
    symbol: string
    quantity: number
    entryBar: string
    exitBar: string
    entryPriceRaw: number
    entryPrice: number
    exitPriceRaw: number
    exitPrice: number
    stopPrice: number
    endedBy: Trade['endedBy']
    slippageBps: number
    gross: number
    costsAsSettled: LabeledCosts
    /** Null when the policy names a rate set this build does not know. */
    costsCurrent: LabeledCosts | null
    /** True when the two breakdowns differ, so the screen can point it out. */
    costsDiffer: boolean
  } | null
  index: DayRecord['index'] | null
}

export interface DayDetailInput {
  date: string
  days: readonly DayRecord[]
  selections: readonly Selection[]
  rankings: readonly Ranking[]
  policy: readonly PolicyEntry[]
  rateSets?: readonly CostRateSet[]
}

const STATUS_TEXT: Record<DayStatus, string> = {
  trade: 'Trade completed',
  no_trade: 'No trade recorded',
  closed: 'Exchange closed',
  selected: 'Stock selected, not yet settled',
  no_selection: 'No stock selected',
  ranked: 'Ranked, not yet selected',
  unknown: 'No record for this day',
}

function labeled(costs: Trade['costs'], rateSetId: string, gross: number, sets: readonly CostRateSet[]): LabeledCosts {
  return {
    costs,
    rateSetId,
    provisional: isProvisional(rateSetId, sets),
    net: Math.round((gross - costs.total) * 100) / 100,
  }
}

function describeTrade(trade: Trade, policy: readonly PolicyEntry[], sets: readonly CostRateSet[]) {
  const costsAsSettled = labeled(trade.costs, trade.rateSetId, trade.gross, sets)

  // The rate set the policy names now: the latest entry, whatever its start date.
  const latest = policy.reduce<PolicyEntry | undefined>(
    (best, p) => (best === undefined || p.effectiveFrom > best.effectiveFrom ? p : best),
    undefined,
  )
  const current = latest ?? policyInForce(policy, '9999-12-31')
  let costsCurrent: LabeledCosts | null = null
  try {
    const rates = costRatesFor(current, sets)
    costsCurrent = labeled(
      tradeCosts(trade.entryPrice, trade.exitPrice, trade.quantity, rates),
      current.rateSetId,
      trade.gross,
      sets,
    )
  } catch {
    costsCurrent = null
  }

  return {
    symbol: trade.symbol,
    quantity: trade.quantity,
    entryBar: trade.entryBar,
    exitBar: trade.exitBar,
    entryPriceRaw: trade.entryPriceRaw,
    entryPrice: trade.entryPrice,
    exitPriceRaw: trade.exitPriceRaw,
    exitPrice: trade.exitPrice,
    stopPrice: trade.stopPrice,
    endedBy: trade.endedBy,
    slippageBps: trade.slippageBps,
    gross: trade.gross,
    costsAsSettled,
    costsCurrent,
    costsDiffer: costsCurrent !== null && costsCurrent.costs.total !== costsAsSettled.costs.total,
  }
}

export function buildDayDetail(input: DayDetailInput): DayDetail {
  const sets = input.rateSets ?? RATE_SETS
  const day = input.days.find((d) => d.date === input.date) ?? null
  const selection = input.selections.find((s) => s.date === input.date) ?? null
  const ranking = input.rankings.find((r) => r.date === input.date) ?? null

  let status: DayStatus = 'unknown'
  if (day) status = day.kind
  else if (selection) status = selection.status === 'selected' ? 'selected' : 'no_selection'
  else if (ranking) status = 'ranked'

  return {
    date: input.date,
    status,
    statusText: STATUS_TEXT[status],
    ...(day?.kind === 'no_trade' && day.reason ? { noTradeReason: day.reason } : {}),
    ranking: ranking
      ? {
          basedOnDate: ranking.basedOnDate,
          generatedAt: ranking.generatedAt,
          tiebreak: ranking.tiebreak,
          entries: ranking.entries,
        }
      : null,
    selection: selection
      ? {
          status: selection.status,
          ...(selection.symbol !== undefined ? { symbol: selection.symbol } : {}),
          ...(selection.rank !== undefined ? { rank: selection.rank } : {}),
          generatedAt: selection.generatedAt,
          newsUnavailable: selection.newsUnavailable,
          skipped: selection.skipped ?? [],
          ...(selection.reason !== undefined ? { reason: selection.reason } : {}),
        }
      : null,
    trade: day?.kind === 'trade' && day.trade ? describeTrade(day.trade, input.policy, sets) : null,
    index: day?.index ?? null,
  }
}

/** The dates that have any record, newest first, for the list of days. */
export function listDays(input: Pick<DayDetailInput, 'days' | 'selections' | 'rankings'>): string[] {
  const dates = new Set<string>()
  for (const d of input.days) dates.add(d.date)
  for (const s of input.selections) dates.add(s.date)
  for (const r of input.rankings) dates.add(r.date)
  return [...dates].sort().reverse()
}
