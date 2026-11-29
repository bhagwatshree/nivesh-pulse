// Settling one trading day (spec 003, contracts/settlement-and-scorecard.md, research R5 to R7 and R12).
// Pure: the caller supplies the day's candles, the selection, the policy and the time.
//
// Rules in brief: buy at the first bar's open and sell at the last bar's close, each worsened by the
// slippage allowance; sell earlier at the stop if a bar reaches it (at the bar's open if it gaps below);
// never value a trade with a guessed price. Every trade reconciles: gross minus costs equals net.

import type { DayRecord, PolicyEntry, Selection, Trade } from '../../lib/evaluationSchemas'
import type { Candle } from '../../types'
import { roundTripCosts, type CostRates } from '../costs'
import { RATE_SETS, costRatesFor, fillPrice, type CostRateSet } from './policy'

/** The close can only be filled from a bar at or after this time (the last bar of a full session). */
const LAST_BAR_FROM = '15:25'

export interface SettleInput {
  date: string
  policy: PolicyEntry
  rateSets?: readonly CostRateSet[]
  /** The day's selection, or null if none was stored. */
  selection: Selection | null
  /** The selected stock's candles: null when they could not be read, [] when there were none. */
  stockCandles: Candle[] | null
  /** The Nifty 50 index candles, same convention. */
  indexCandles: Candle[] | null
  nowMs: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Round-trip costs for a fill pair, rounded to the paisa; shared with the day view so both compute alike. */
export function tradeCosts(entryPrice: number, exitPrice: number, quantity: number, rates: CostRates): Trade['costs'] {
  const raw = roundTripCosts(entryPrice, exitPrice, quantity, rates)
  const costs = {
    brokerage: round2(raw.brokerage),
    stt: round2(raw.stt),
    exchangeTxn: round2(raw.exchangeTxn),
    sebiFees: round2(raw.sebiFees),
    gst: round2(raw.gst),
    stampDuty: round2(raw.stampDuty),
    slippage: round2(raw.slippage),
    total: 0,
  }
  costs.total = round2(
    costs.brokerage + costs.stt + costs.exchangeTxn + costs.sebiFees + costs.gst + costs.stampDuty + costs.slippage,
  )
  return costs
}

function indexDay(candles: Candle[] | null): DayRecord['index'] | undefined {
  if (!candles || candles.length === 0) return undefined
  const first = candles[0]
  const last = candles[candles.length - 1]
  return { open: first.open, close: last.close, openBar: first.time, closeBar: last.time }
}

export function settleDay(input: SettleInput): DayRecord {
  const settledAt = new Date(input.nowMs).toISOString()
  const index = indexDay(input.indexCandles)
  const noTrade = (reason: string): DayRecord => ({
    date: input.date,
    kind: 'no_trade',
    reason,
    ...(index ? { index } : {}),
    settledAt,
  })

  // A holiday: the index and the stock both have no candles at all.
  const indexEmpty = input.indexCandles !== null && input.indexCandles.length === 0
  const stockEmpty = input.stockCandles === null || input.stockCandles.length === 0
  if (indexEmpty && stockEmpty) return { date: input.date, kind: 'closed', settledAt }

  if (!input.selection || input.selection.status !== 'selected' || !input.selection.symbol)
    return noTrade('no_selection')

  const candles = input.stockCandles
  if (!candles || candles.length === 0) return noTrade('data_unavailable')
  const first = candles[0]
  const last = candles[candles.length - 1]
  // No volume in the first bar means the stock did not trade at the open (halted or not yet open).
  if (first.volume <= 0) return noTrade('data_unavailable')

  const { policy } = input
  const entryPriceRaw = first.open
  const entryPrice = fillPrice(entryPriceRaw, 'buy', policy.slippageBps)
  const quantity = Math.floor((policy.capital * policy.positionFraction) / entryPrice)
  if (quantity < 1) return noTrade('price_above_allocation')

  // The benchmark comparison needs the index; without it the day cannot be judged, so it is not a trade.
  if (!index) return noTrade('data_unavailable')

  const rates = costRatesFor(policy, input.rateSets ?? RATE_SETS)
  const stopPrice = round2(entryPrice * (1 - policy.stopFraction))

  // Walk the bars in time order. A bar whose low reaches the stop ends the trade, even if the same bar
  // also trades higher (the stop is assumed to hit first). A gap below the stop fills at the bar's open.
  let exitRaw: number | undefined
  let exitBar = ''
  let endedBy: Trade['endedBy'] = 'close'
  for (const bar of candles) {
    if (bar.low <= stopPrice) {
      exitRaw = Math.min(stopPrice, bar.open)
      exitBar = bar.time
      endedBy = 'stop'
      break
    }
  }
  if (exitRaw === undefined) {
    // No stop: the close needs a real last bar. Never guess a price from a short or incomplete session.
    if (last.time < LAST_BAR_FROM) return noTrade('unfillable_close')
    exitRaw = last.close
    exitBar = last.time
  }

  const exitPrice = fillPrice(exitRaw, 'sell', policy.slippageBps)
  const costs = tradeCosts(entryPrice, exitPrice, quantity, rates)
  const gross = round2((exitPrice - entryPrice) * quantity)
  const net = round2(gross - costs.total)

  return {
    date: input.date,
    kind: 'trade',
    trade: {
      symbol: input.selection.symbol,
      quantity,
      entryBar: first.time,
      exitBar,
      entryPriceRaw,
      entryPrice,
      exitPriceRaw: exitRaw,
      exitPrice,
      stopPrice,
      endedBy,
      rateSetId: policy.rateSetId,
      slippageBps: policy.slippageBps,
      costs,
      gross,
      net,
    },
    index,
    settledAt,
  }
}
