import { describe, expect, it } from 'vitest'
import { UpstoxResponseShapeError, mapCandleResponse, mapQuoteResponse } from '../mappers'
import { UpstoxCandleResponseSchema, UpstoxQuoteResponseSchema } from '../schemas'

// Boundary: Upstox upstream responses. Fixtures are synthetic, shaped per the
// documented contract (no real tokens or account data).

const validCandles = {
  status: 'success',
  data: { candles: [['2026-09-16T10:15:00+05:30', 100, 101, 99, 100.5, 1200, 0]] },
}
const validQuotes = {
  status: 'success',
  data: {
    'NSE_EQ:RELIANCE': {
      symbol: 'RELIANCE',
      last_price: 1400,
      ohlc: { open: 1, high: 2, low: 0.5, close: 1.5 },
      volume: 10,
    },
  },
}

describe('Upstox candle response boundary', () => {
  it('accepts a valid payload and tolerates unknown extra fields', () => {
    expect(UpstoxCandleResponseSchema.safeParse(validCandles).success).toBe(true)
    const extra = { ...validCandles, newField: { a: 1 }, data: { ...validCandles.data, cursor: 'x' } }
    expect(mapCandleResponse(extra)).toHaveLength(1)
  })

  it('rejects a missing required field', () => {
    expect(UpstoxCandleResponseSchema.safeParse({ status: 'success', data: {} }).success).toBe(false)
    expect(() => mapCandleResponse({ status: 'success', data: {} })).toThrow(UpstoxResponseShapeError)
  })

  it('rejects a wrong type (price as string) as a shape error, not a NaN candle', () => {
    const bad = { status: 'success', data: { candles: [['2026-09-16T10:15:00+05:30', '100', 101, 99, 100.5, 1200]] } }
    expect(() => mapCandleResponse(bad)).toThrow(UpstoxResponseShapeError)
  })

  it('the shape error never contains payload values', () => {
    const bad = { status: 'SECRET-STATUS', data: 'SECRET-DATA' }
    try {
      mapCandleResponse(bad)
      expect.unreachable()
    } catch (e) {
      expect((e as Error).message).not.toContain('SECRET-DATA')
    }
  })
})

describe('Upstox quote response boundary', () => {
  it('accepts a valid payload and tolerates unknown extra fields', () => {
    expect(UpstoxQuoteResponseSchema.safeParse(validQuotes).success).toBe(true)
    const extra = {
      ...validQuotes,
      data: { 'NSE_EQ:RELIANCE': { ...validQuotes.data['NSE_EQ:RELIANCE'], depth: { buy: [] } } },
    }
    expect(mapQuoteResponse(extra)[0]).toMatchObject({ key: 'NSE_EQ:RELIANCE', lastPrice: 1400, symbol: 'RELIANCE' })
  })

  it('does not reject a quote whose optional volume/timestamp come back as strings (live data must keep working)', () => {
    const payload = {
      data: { 'NSE_EQ:TCS': { last_price: 3500, volume: '1200', timestamp: '2026-09-16T10:15:00+05:30' } },
    }
    const [quote] = mapQuoteResponse(payload)
    expect(quote?.lastPrice).toBe(3500)
    expect(quote?.volume).toBeUndefined()
    expect(quote?.timestampMs).toBeUndefined()
  })

  it('rejects wrong types and missing data', () => {
    expect(() => mapQuoteResponse({ status: 'success', data: { X: { last_price: '5' } } })).toThrow(
      UpstoxResponseShapeError,
    )
    expect(() => mapQuoteResponse({ status: 'success' })).toThrow(UpstoxResponseShapeError)
    expect(() => mapQuoteResponse(null)).toThrow(UpstoxResponseShapeError)
  })
})
