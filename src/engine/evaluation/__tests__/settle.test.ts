import { describe, expect, it } from 'vitest'
import { settleDay, type SettleInput } from '../settle'
import { DayRecordSchema } from '../../../lib/evaluationSchemas'
import { fillPrice } from '../policy'
import { makePolicy, makeSelection } from '../__fixtures__/ledger'
import { timeOf, walkCandles, withBar } from '../__fixtures__/candles'
import type { Candle } from '../../../types'

const DATE = '2026-12-02'
const NOW = Date.parse('2026-12-02T10:20:00Z') // 15:50 IST
const policy = makePolicy('2026-12-01')

const normal = walkCandles(75, 3000, 3060) // 09:15 to 15:25, opens at 3000, closes at 3060
const index = walkCandles(75, 25000, 25100, 5)

function input(overrides: Partial<SettleInput> = {}): SettleInput {
  return {
    date: DATE,
    policy,
    selection: makeSelection(DATE, 'TCS'),
    stockCandles: normal,
    indexCandles: index,
    nowMs: NOW,
    ...overrides,
  }
}

function tradeOf(record: ReturnType<typeof settleDay>) {
  expect(record.kind).toBe('trade')
  return record.trade!
}

describe('a normal day (no stop reached)', () => {
  const record = settleDay(input())
  const trade = tradeOf(record)

  it('buys at the first bar open and sells at the last bar close, each worsened by the slippage allowance', () => {
    expect(trade).toMatchObject({
      symbol: 'TCS',
      entryBar: '09:15',
      exitBar: '15:25',
      entryPriceRaw: 3000,
      entryPrice: fillPrice(3000, 'buy', 10),
      exitPriceRaw: 3060,
      exitPrice: fillPrice(3060, 'sell', 10),
      endedBy: 'close',
      rateSetId: policy.rateSetId,
      slippageBps: 10,
    })
  })

  it('uses whole shares, at most 40% of capital', () => {
    expect(Number.isInteger(trade.quantity)).toBe(true)
    expect(trade.quantity).toBe(Math.floor((20000 * 0.4) / trade.entryPrice))
    expect(trade.quantity * trade.entryPrice).toBeLessThanOrEqual(8000)
  })

  it('places the stop 2% below the entry price', () => {
    expect(trade.stopPrice).toBe(Math.round(trade.entryPrice * 0.98 * 100) / 100)
  })

  it('reconciles: gross minus total costs equals net, and slippage is not charged twice (SC-003)', () => {
    expect(Math.abs(trade.gross - trade.costs.total - trade.net)).toBeLessThan(0.005)
    expect(trade.gross).toBeCloseTo((trade.exitPrice - trade.entryPrice) * trade.quantity, 2)
    expect(trade.costs.slippage).toBe(0)
    expect(trade.costs.total).toBeGreaterThan(0)
  })

  it('stores the index open and close with their bar times, a timestamp, and passes the day-record schema', () => {
    expect(record.index).toEqual({ open: 25000, close: 25100, openBar: '09:15', closeBar: '15:25' })
    expect(record.settledAt).toBe(new Date(NOW).toISOString())
    expect(DayRecordSchema.safeParse(record).success).toBe(true)
  })
})

describe('the protective stop', () => {
  // Entry 3003 after slippage, so the stop is 2942.94.
  it('exits at the stop price when a bar trades through it but opened above it', () => {
    const candles = withBar(normal, 30, { open: 2955, high: 2956, low: 2938, close: 2940 })
    const trade = tradeOf(settleDay(input({ stockCandles: candles })))
    expect(trade).toMatchObject({ endedBy: 'stop', exitBar: '11:45', exitPriceRaw: 2942.94 })
    expect(trade.exitPrice).toBe(fillPrice(2942.94, 'sell', 10))
    expect(trade.net).toBeLessThan(0)
  })

  it("exits at that bar's open when the price gaps below the stop", () => {
    const candles = withBar(normal, 20, { open: 2900, high: 2905, low: 2890, close: 2895 })
    const trade = tradeOf(settleDay(input({ stockCandles: candles })))
    expect(trade).toMatchObject({ endedBy: 'stop', exitBar: '10:55', exitPriceRaw: 2900 })
  })

  it('assumes the stop hit first when one bar reaches both the stop and a higher price', () => {
    const candles = withBar(normal, 10, { open: 3000, high: 3100, low: 2940, close: 3090 })
    const trade = tradeOf(settleDay(input({ stockCandles: candles })))
    expect(trade).toMatchObject({ endedBy: 'stop', exitBar: '10:05', exitPriceRaw: 2942.94 })
  })

  it('can stop out in the very first bar', () => {
    const candles = withBar(normal, 0, { low: 2900 })
    expect(tradeOf(settleDay(input({ stockCandles: candles }))).exitBar).toBe('09:15')
  })

  it('still stands when the session data is short, because the stop filled before the data ended', () => {
    const short = withBar(walkCandles(40, 3000, 3030), 30, { open: 2955, low: 2938, high: 2956, close: 2940 })
    expect(tradeOf(settleDay(input({ stockCandles: short }))).endedBy).toBe('stop')
  })

  it('moves with the policy: a wider stop is not reached by the same bar', () => {
    const candles = withBar(normal, 30, { open: 2955, high: 2956, low: 2938, close: 2940 })
    const wide = makePolicy('2026-12-01', { stopFraction: 0.05 })
    expect(tradeOf(settleDay(input({ stockCandles: candles, policy: wide }))).endedBy).toBe('close')
  })
})

describe('sizing', () => {
  it('records no trade when one share costs more than the 40% allocation', () => {
    const dear = walkCandles(75, 9000, 9050)
    expect(settleDay(input({ stockCandles: dear }))).toMatchObject({
      kind: 'no_trade',
      reason: 'price_above_allocation',
    })
  })

  it('never buys more than the allocation allows, for any capital', () => {
    for (const capital of [10000, 20000, 123456]) {
      const trade = tradeOf(settleDay(input({ policy: makePolicy('2026-12-01', { capital }) })))
      expect(trade.quantity).toBeLessThanOrEqual(Math.floor((capital * 0.4) / trade.entryPrice))
      expect(trade.quantity).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('days without a trade', () => {
  it('records no_selection when nothing was selected, or the selection was "none"', () => {
    expect(settleDay(input({ selection: null }))).toMatchObject({ kind: 'no_trade', reason: 'no_selection' })
    const none = {
      date: DATE,
      status: 'none' as const,
      reason: 'no_ranking',
      newsUnavailable: true,
      generatedAt: '2026-12-02T02:50:00Z',
    }
    expect(settleDay(input({ selection: none }))).toMatchObject({ kind: 'no_trade', reason: 'no_selection' })
  })

  it('records data_unavailable when the stock has no candles (fetch failed or none returned)', () => {
    expect(settleDay(input({ stockCandles: null }))).toMatchObject({ kind: 'no_trade', reason: 'data_unavailable' })
    expect(settleDay(input({ stockCandles: [] }))).toMatchObject({ kind: 'no_trade', reason: 'data_unavailable' })
  })

  it('records data_unavailable when the stock did not trade at the open (first bar has no volume)', () => {
    const halted = withBar(normal, 0, { volume: 0 })
    expect(settleDay(input({ stockCandles: halted }))).toMatchObject({ kind: 'no_trade', reason: 'data_unavailable' })
  })

  it('records data_unavailable when the index could not be read, since the comparison needs it', () => {
    expect(settleDay(input({ indexCandles: null }))).toMatchObject({ kind: 'no_trade', reason: 'data_unavailable' })
  })

  it('records a closed day when the index and the stock have no candles at all (a holiday)', () => {
    const record = settleDay(input({ stockCandles: [], indexCandles: [] }))
    expect(record).toMatchObject({ date: DATE, kind: 'closed' })
    expect(record.trade).toBeUndefined()
    expect(DayRecordSchema.safeParse(record).success).toBe(true)
    expect(settleDay(input({ stockCandles: null, indexCandles: [], selection: null })).kind).toBe('closed')
  })

  it('records unfillable_close when the last bar is before 15:25 and no stop was hit', () => {
    const short = walkCandles(60, 3000, 3030) // ends at 14:10
    expect(timeOf(59)).toBe('14:10')
    expect(settleDay(input({ stockCandles: short }))).toMatchObject({ kind: 'no_trade', reason: 'unfillable_close' })
  })

  it('keeps a valid index on a no-trade day when it has one', () => {
    expect(settleDay(input({ selection: null })).index).toBeDefined()
  })
})

describe('rate sets and policy', () => {
  it('refuses to settle with an unknown cost rate set instead of using other rates', () => {
    const bad = makePolicy('2026-12-01', { rateSetId: 'no-such-set' })
    expect(() => settleDay(input({ policy: bad }))).toThrow('no-such-set')
  })

  it('works from raw candles of any length without mutating them', () => {
    const copy: Candle[] = JSON.parse(JSON.stringify(normal))
    settleDay(input())
    expect(normal).toEqual(copy)
  })
})
