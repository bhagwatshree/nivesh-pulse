// Upstream response schemas for Upstox (spec 002, contracts/boundary-schemas.md §B).
// Model only the fields the app consumes; tolerate extra fields so a harmless
// upstream addition never causes an outage.

import { z } from 'zod'

/** [timestamp, open, high, low, close, volume, open_interest?] */
const CandleTuple = z.tuple(
  [z.string(), z.number(), z.number(), z.number(), z.number(), z.number().nullish()],
  z.unknown(),
)

export const UpstoxCandleResponseSchema = z.looseObject({
  status: z.string().optional(),
  data: z.looseObject({ candles: z.array(CandleTuple) }),
})

const QuoteEntry = z.looseObject({
  last_price: z.number(),
  symbol: z.string().optional(),
  trading_symbol: z.string().optional(),
  ohlc: z
    .looseObject({
      open: z.number().optional(),
      high: z.number().optional(),
      low: z.number().optional(),
      close: z.number().optional(),
    })
    .optional(),
  volume: z.number().optional().catch(undefined),
  // Upstox has returned this as a number or a string; the app only uses it when numeric.
  timestamp: z.number().optional().catch(undefined),
})

export const UpstoxQuoteResponseSchema = z.looseObject({
  status: z.string().optional(),
  data: z.record(z.string(), QuoteEntry),
})

// --- Responses the scheduled scan consumes directly from Upstox -----------

export const UpstoxCorporateActionsSchema = z.looseObject({
  data: z
    .array(
      z.looseObject({
        name: z.string(),
        expiry_date: z.string(),
        amount: z.number().nullable(),
        ratio: z.string().nullable(),
      }),
    )
    .optional(),
})

export const UpstoxKeyRatiosSchema = z.looseObject({
  data: z.array(z.looseObject({ name: z.string(), company_value: z.string(), sector_value: z.string() })).optional(),
})

export const UpstoxNewsSchema = z.looseObject({
  data: z
    .record(
      z.string(),
      z.array(
        z.looseObject({
          heading: z.string(),
          summary: z.string(),
          article_link: z.string(),
          published_time: z.number(),
        }),
      ),
    )
    .optional(),
})
