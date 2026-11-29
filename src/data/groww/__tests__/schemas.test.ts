import { describe, expect, it } from 'vitest'
import { GrowwResponseShapeError, mapGrowwCandleResponse, mapGrowwQuoteResponse } from '../mappers'
import { GrowwCandleResponseSchema, GrowwQuoteResponseSchema } from '../schemas'

// Boundary: Groww upstream responses (synthetic fixtures shaped per the documented contract).

describe('Groww quote response boundary', () => {
  const valid = { status: 'SUCCESS', last_price: 1400, ohlc: { open: 1, high: 2, low: 0.5, close: 1.5 }, volume: 10 }

  it('accepts a valid payload and tolerates unknown extra fields', () => {
    expect(GrowwQuoteResponseSchema.safeParse(valid).success).toBe(true)
    expect(mapGrowwQuoteResponse({ ...valid, week_52_high: 9 }, 'RELIANCE')).toMatchObject({
      lastPrice: 1400,
      symbol: 'RELIANCE',
    })
  })

  it('rejects a missing or mistyped last_price', () => {
    expect(() => mapGrowwQuoteResponse({ status: 'SUCCESS' }, 'X')).toThrow(GrowwResponseShapeError)
    expect(() => mapGrowwQuoteResponse({ last_price: '1400' }, 'X')).toThrow(GrowwResponseShapeError)
    expect(() => mapGrowwQuoteResponse(null, 'X')).toThrow(GrowwResponseShapeError)
  })
})

describe('Groww candle response boundary', () => {
  const valid = { status: 'SUCCESS', payload: { candles: [[1789553700, 100, 101, 99, 100.5, 1200, null]] } }

  it('accepts a valid payload, including a null volume, and tolerates extra fields', () => {
    expect(GrowwCandleResponseSchema.safeParse(valid).success).toBe(true)
    const withNullVolume = { ...valid, payload: { candles: [[1789553700, 1, 2, 0.5, 1.5, null, null]], extra: 1 } }
    expect(mapGrowwCandleResponse(withNullVolume)[0]?.volume).toBe(0)
  })

  it('rejects a missing payload and mistyped prices', () => {
    expect(() => mapGrowwCandleResponse({ status: 'SUCCESS' })).toThrow(GrowwResponseShapeError)
    expect(() => mapGrowwCandleResponse({ payload: { candles: [[1789553700, '100', 1, 1, 1, 1]] } })).toThrow(
      GrowwResponseShapeError,
    )
  })
})
