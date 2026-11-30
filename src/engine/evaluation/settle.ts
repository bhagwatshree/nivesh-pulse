// Settling one trading day (spec 003, contracts/settlement-and-scorecard.md, research R5 to R7 and R12).
// Pure: the caller supplies the day's candles, the selection, the policy and the time.
//
// Rules in brief: buy at the first bar's open and sell at the close of the 15:10 bar (the position is
// closed before the 15:15 square-off window, spec FR-004), each worsened by the slippage allowance;
// sell earlier at the stop if a bar reaches it (at the bar's open if it gaps below); never value a trade
// with a guessed price. Every trade reconciles: gross minus costs equals net.
//
// The entry and the exit can be recorded live by their own jobs (09:20 and 15:17 IST). When a stored
// entry or exit is passed in, it is used as it is; otherwise it is worked out here from the candles by
// the same functions, so the two paths cannot disagree.

import type { DayRecord, EntryRecord, ExitRecord, PolicyEntry, Selection, Trade } from '../../lib/evaluationSchemas'
import type { Candle } from '../../types'
import { roundTripCosts, type CostRates } from '../costs'
import { RATE_SETS, costRatesFor, fillPrice, type CostRateSet } from './policy'

/** The position is closed at the close of the bar that starts at this time (it ends at 15:15 IST). */
export const EXIT_BAR = '15:10'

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
  /** The entry and exit recorded live that day, if the jobs ran. */
  entry?: EntryRecord | null
  exit?: ExitRecord | null
}

/** An entry or exit without its timestamp: what the rules produce. */
export type EntryFields = Pick<
  EntryRecord,
  | 'date'
  | 'symbol'
  | 'quantity'
  | 'entryBar'
  | 'entryPriceRaw'
  | 'entryPrice'
  | 'stopPrice'
  | 'rateSetId'
  | 'slippageBps'
>
export type ExitFields = Pick<ExitRecord, 'date' | 'symbol' | 'exitBar' | 'exitPriceRaw' | 'exitPrice' | 'endedBy'>

const round2 = (n: number) => Math.round(n * 100) / 100

/** The bars that count: from the open to the close of the exit bar. Later bars are never used. */
export function sessionBars(candles: Candle[]): Candle[] {
  return candles.filter((c) => c.time <= EXIT_BAR)
}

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
  if (!candles) return undefined
  const bars = sessionBars(candles)
  if (bars.length === 0) return undefined
  const first = bars[0]
  const last = bars[bars.length - 1]
  return { open: first.open, close: last.close, openBar: first.time, closeBar: last.time }
}

// ------------------------------------------------------------------------------------------ entry

export type EntryResult = { ok: true; entry: EntryFields } | { ok: false; reason: string }

/** The simulated buy: the first bar's open, worsened by slippage, in whole shares within the allocation. */
export function buildEntry(input: {
  date: string
  policy: PolicyEntry
  selection: Selection | null
  stockCandles: Candle[] | null
}): EntryResult {
  const { policy, selection } = input
  if (!selection || selection.status !== 'selected' || !selection.symbol) return { ok: false, reason: 'no_selection' }
  const bars = input.stockCandles ? sessionBars(input.stockCandles) : []
  if (bars.length === 0) return { ok: false, reason: 'data_unavailable' }
  const first = bars[0]
  // No volume in the first bar means the stock did not trade at the open (halted or not yet open).
  if (first.volume <= 0) return { ok: false, reason: 'data_unavailable' }

  const entryPrice = fillPrice(first.open, 'buy', policy.slippageBps)
  const quantity = Math.floor((policy.capital * policy.positionFraction) / entryPrice)
  if (quantity < 1) return { ok: false, reason: 'price_above_allocation' }
  return {
    ok: true,
    entry: {
      date: input.date,
      symbol: selection.symbol,
      quantity,
      entryBar: first.time,
      entryPriceRaw: first.open,
      entryPrice,
      stopPrice: round2(entryPrice * (1 - policy.stopFraction)),
      rateSetId: policy.rateSetId,
      slippageBps: policy.slippageBps,
    },
  }
}

// ------------------------------------------------------------------------------------------- exit

export type ExitResult = { ok: true; exit: ExitFields } | { ok: false; reason: string }

/**
 * The simulated sell. Walk the bars in time order: a bar whose low reaches the stop ends the trade, even
 * if the same bar also trades higher (the stop is assumed to hit first), and a gap below the stop fills
 * at the bar's open. With no stop, sell at the close of the 15:10 bar; a session that stopped earlier is
 * never guessed at.
 */
export function buildExit(input: {
  date: string
  symbol: string
  stopPrice: number
  slippageBps: number
  stockCandles: Candle[] | null
}): ExitResult {
  const bars = input.stockCandles ? sessionBars(input.stockCandles) : []
  if (bars.length === 0) return { ok: false, reason: 'data_unavailable' }

  for (const bar of bars) {
    if (bar.low <= input.stopPrice) {
      const raw = Math.min(input.stopPrice, bar.open)
      return {
        ok: true,
        exit: {
          date: input.date,
          symbol: input.symbol,
          exitBar: bar.time,
          exitPriceRaw: raw,
          exitPrice: fillPrice(raw, 'sell', input.slippageBps),
          endedBy: 'stop',
        },
      }
    }
  }
  const last = bars[bars.length - 1]
  if (last.time !== EXIT_BAR) return { ok: false, reason: 'unfillable_close' }
  return {
    ok: true,
    exit: {
      date: input.date,
      symbol: input.symbol,
      exitBar: last.time,
      exitPriceRaw: last.close,
      exitPrice: fillPrice(last.close, 'sell', input.slippageBps),
      endedBy: 'close',
    },
  }
}

// ---------------------------------------------------------------------------------------- the day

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

  const { policy } = input
  const rates = costRatesFor(policy, input.rateSets ?? RATE_SETS)

  // The entry: as recorded live, or worked out from the candles.
  let entry: EntryFields
  let entrySource: NonNullable<Trade['entrySource']> = 'settle'
  if (input.entry) {
    entry = input.entry
    entrySource = 'live'
  } else {
    const built = buildEntry(input)
    if (!built.ok) return noTrade(built.reason)
    entry = built.entry
  }

  // The benchmark comparison needs the index; without it the day cannot be judged, so it is not a trade.
  if (!index) return noTrade('data_unavailable')

  let exit: ExitFields
  let exitSource: NonNullable<Trade['exitSource']> = 'settle'
  if (input.exit) {
    exit = input.exit
    exitSource = 'live'
  } else {
    const built = buildExit({
      ...input,
      symbol: entry.symbol,
      stopPrice: entry.stopPrice,
      slippageBps: entry.slippageBps,
    })
    if (!built.ok) return noTrade(built.reason)
    exit = built.exit
  }

  const costs = tradeCosts(entry.entryPrice, exit.exitPrice, entry.quantity, rates)
  const gross = round2((exit.exitPrice - entry.entryPrice) * entry.quantity)
  const net = round2(gross - costs.total)

  return {
    date: input.date,
    kind: 'trade',
    trade: {
      symbol: entry.symbol,
      quantity: entry.quantity,
      entryBar: entry.entryBar,
      exitBar: exit.exitBar,
      entryPriceRaw: entry.entryPriceRaw,
      entryPrice: entry.entryPrice,
      exitPriceRaw: exit.exitPriceRaw,
      exitPrice: exit.exitPrice,
      stopPrice: entry.stopPrice,
      endedBy: exit.endedBy,
      rateSetId: policy.rateSetId,
      slippageBps: policy.slippageBps,
      entrySource,
      exitSource,
      costs,
      gross,
      net,
    },
    index,
    settledAt,
  }
}
