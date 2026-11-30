import { describe, expect, it } from 'vitest'
import { buildEntry, buildExit, settleDay, type SettleInput } from '../settle'
import { DayRecordSchema } from '../../../lib/evaluationSchemas'
import { fillPrice } from '../policy'
import { makePolicy, makeSelection } from '../__fixtures__/ledger'
import { timeOf, walkCandles, withBar } from '../__fixtures__/candles'
import type { Candle } from '../../../types'

const DATE = '2026-12-02'
const NOW = Date.parse('2026-12-02T10:20:00Z') // 15:50 IST
const policy = makePolicy('2026-12-01')

const normal = walkCandles(75, 3000, 3060) // 09:15 to 15:25, opens at 3000
const index = walkCandles(75, 25000, 25100, 5)
const EXIT_INDEX = 71 // the 15:10 bar: 09:15 plus 71 five-minute bars
const EXIT_CLOSE = normal[EXIT_INDEX].close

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

  it('buys at the first bar open and sells at the close of the 15:10 bar, each worsened by the slippage allowance', () => {
    expect(trade).toMatchObject({
      symbol: 'TCS',
      entryBar: '09:15',
      exitBar: '15:10',
      entryPriceRaw: 3000,
      entryPrice: fillPrice(3000, 'buy', 10),
      exitPriceRaw: EXIT_CLOSE,
      exitPrice: fillPrice(EXIT_CLOSE, 'sell', 10),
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
    // The benchmark uses the same hours as the trade: open to the close of the 15:10 bar.
    expect(record.index).toEqual({ open: 25000, close: index[EXIT_INDEX].close, openBar: '09:15', closeBar: '15:10' })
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

describe('the 15:10 exit window', () => {
  it('ignores a bar after 15:10 that would have hit the stop', () => {
    const crash = withBar(normal, 73, { open: 2800, low: 2700, high: 2810, close: 2750 }) // the 15:20 bar
    const trade = tradeOf(settleDay(input({ stockCandles: crash })))
    expect(trade).toMatchObject({ endedBy: 'close', exitBar: '15:10' })
  })

  it('still stops out at 15:10 itself', () => {
    const candles = withBar(normal, EXIT_INDEX, { low: 2900, open: 2990 })
    expect(tradeOf(settleDay(input({ stockCandles: candles })))).toMatchObject({ endedBy: 'stop', exitBar: '15:10' })
  })

  it('needs the 15:10 bar itself: a session that ends at 15:05 is unfillable', () => {
    expect(settleDay(input({ stockCandles: normal.slice(0, EXIT_INDEX) }))).toMatchObject({
      kind: 'no_trade',
      reason: 'unfillable_close',
    })
  })
})

describe('buildEntry and buildExit', () => {
  const base = { date: DATE, policy, selection: makeSelection(DATE, 'TCS'), stockCandles: normal }

  it('prices the entry from the first bar and sizes it within the allocation', () => {
    const built = buildEntry(base)
    expect(built).toMatchObject({ ok: true, entry: { symbol: 'TCS', entryBar: '09:15', entryPriceRaw: 3000 } })
  })

  it('has no entry without a selection, without candles, or when one share costs too much', () => {
    expect(buildEntry({ ...base, selection: null })).toEqual({ ok: false, reason: 'no_selection' })
    expect(buildEntry({ ...base, stockCandles: null })).toEqual({ ok: false, reason: 'data_unavailable' })
    expect(buildEntry({ ...base, stockCandles: walkCandles(75, 9000, 9050) })).toEqual({
      ok: false,
      reason: 'price_above_allocation',
    })
  })

  it('ends at the stop or at the 15:10 close, and refuses a session with no data', () => {
    const exit = { date: DATE, symbol: 'TCS', stopPrice: 2942.94, slippageBps: 10 }
    expect(buildExit({ ...exit, stockCandles: normal })).toMatchObject({ ok: true, exit: { endedBy: 'close' } })
    expect(buildExit({ ...exit, stockCandles: withBar(normal, 30, { low: 2900, open: 2955 }) })).toMatchObject({
      ok: true,
      exit: { endedBy: 'stop', exitBar: '11:45' },
    })
    expect(buildExit({ ...exit, stockCandles: [] })).toEqual({ ok: false, reason: 'data_unavailable' })
  })
})

describe('using the entry and exit recorded live', () => {
  const entry = {
    date: DATE,
    symbol: 'TCS',
    quantity: 2,
    entryBar: '09:15',
    entryPriceRaw: 3010,
    entryPrice: 3013.01,
    stopPrice: 2952.75,
    rateSetId: policy.rateSetId,
    slippageBps: 10,
    recordedAt: '2026-12-02T03:52:00Z',
  }
  const exit = {
    date: DATE,
    symbol: 'TCS',
    exitBar: '15:10',
    exitPriceRaw: 3100,
    exitPrice: 3096.9,
    endedBy: 'close' as const,
    recordedAt: '2026-12-02T09:47:00Z',
  }

  it('takes the stored prices as they are and says they were recorded live', () => {
    const trade = tradeOf(settleDay(input({ entry, exit })))
    expect(trade).toMatchObject({
      quantity: 2,
      entryPriceRaw: 3010,
      exitPriceRaw: 3100,
      entrySource: 'live',
      exitSource: 'live',
    })
    expect(Math.abs(trade.gross - trade.costs.total - trade.net)).toBeLessThan(0.005)
  })

  it('works out whichever one is missing from the candles and marks it as settled later', () => {
    expect(tradeOf(settleDay(input({ entry }))).exitSource).toBe('settle')
    expect(tradeOf(settleDay(input({ exit }))).entrySource).toBe('settle')
    expect(tradeOf(settleDay(input())).entrySource).toBe('settle')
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

  it('records unfillable_close when the session data ends before the 15:10 bar and no stop was hit', () => {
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
