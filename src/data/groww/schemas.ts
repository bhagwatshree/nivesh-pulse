// Upstream response schemas for Groww (spec 002, contracts/boundary-schemas.md §B).
// Only consumed fields are modelled; extra fields are tolerated.

import { z } from 'zod'

export const GrowwQuoteResponseSchema = z.looseObject({
  status: z.string().optional(),
  last_price: z.number(),
  ohlc: z
    .looseObject({
      open: z.number().optional(),
      high: z.number().optional(),
      low: z.number().optional(),
      close: z.number().optional(),
    })
    .optional(),
  volume: z.number().optional(),
})

/** [timestamp (epoch number/string or ISO string), open, high, low, close, volume, ...] */
const GrowwCandleTuple = z.tuple(
  [z.union([z.string(), z.number()]), z.number(), z.number(), z.number(), z.number(), z.number().nullish()],
  z.unknown(),
)

export const GrowwCandleResponseSchema = z.looseObject({
  status: z.string().optional(),
  payload: z.looseObject({ candles: z.array(GrowwCandleTuple) }),
})
