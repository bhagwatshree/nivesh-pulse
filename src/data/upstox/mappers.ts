import type { Candle } from '../../types'
import { UpstoxCandleResponseSchema, UpstoxQuoteResponseSchema } from './schemas'

export class UpstoxResponseShapeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UpstoxResponseShapeError'
  }
}

/**
 * Maps Upstox's Intraday Candle Data V3 response into this app's Candle
 * shape. Contract verified against
 * https://upstox.com/developer/api-documentation/v3/get-intra-day-candle-data/
 * (fetched 2026-09-16): each candle is
 * [timestamp, open, high, low, close, volume, open_interest].
 *
 * Deliberately sorts by parsed timestamp rather than trusting response
 * order — Upstox candles are commonly newest-first, but that ordering
 * isn't part of the documented contract, and relying on undocumented
 * ordering is exactly the kind of thing that breaks silently later.
 */
export function mapCandleResponse(response: unknown): Candle[] {
  const checked = UpstoxCandleResponseSchema.safeParse(response)
  if (!checked.success) {
    const status = (response as { status?: unknown } | null)?.status
    throw new UpstoxResponseShapeError(`Unexpected candle response shape from Upstox (status: ${String(status)})`)
  }

  return checked.data.data.candles
    .map(([timestamp, open, high, low, close, volume]) => {
      const parsedTime = new Date(timestamp)
      if (Number.isNaN(parsedTime.getTime())) {
        throw new UpstoxResponseShapeError(`Unparseable candle timestamp from Upstox: ${String(timestamp)}`)
      }
      return {
        sortKey: parsedTime.getTime(),
        candle: {
          time: parsedTime.toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }),
          open,
          high,
          low,
          close,
          volume: volume ?? 0,
        } satisfies Candle,
      }
    })
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((entry) => entry.candle)
}

export interface QuoteSnapshot {
  /** The key Upstox used for this entry in the response's data object. */
  key: string
  symbol?: string
  lastPrice: number
  open?: number
  high?: number
  low?: number
  close?: number
  volume?: number
  timestampMs?: number
}

/**
 * Maps Upstox's full market quote response into a flat list. Contract
 * verified against
 * https://upstox.com/developer/api-documentation/get-full-market-quote/
 * (fetched 2026-09-16): `data` is a dict of per-instrument quote objects
 * with last_price, ohlc{open,high,low,close}, volume, timestamp, symbol.
 * The exact key Upstox uses for each entry isn't pinned down by that
 * documentation excerpt, so this reads it generically off Object.entries
 * rather than assuming a specific key format.
 */
export function mapQuoteResponse(response: unknown): QuoteSnapshot[] {
  const checked = UpstoxQuoteResponseSchema.safeParse(response)
  if (!checked.success) {
    const issue = checked.error.issues[0]
    // data -> <entry key> -> field: name the entry (an instrument key, not a secret), never a value.
    if (issue && issue.path[0] === 'data' && typeof issue.path[1] === 'string') {
      throw new UpstoxResponseShapeError(`Quote entry "${issue.path[1]}" is missing a numeric last_price`)
    }
    const status = (response as { status?: unknown } | null)?.status
    throw new UpstoxResponseShapeError(`Unexpected quote response shape from Upstox (status: ${String(status)})`)
  }

  return Object.entries(checked.data.data).map(([key, entry]) => ({
    key,
    symbol: entry.symbol ?? entry.trading_symbol,
    lastPrice: entry.last_price,
    open: entry.ohlc?.open,
    high: entry.ohlc?.high,
    low: entry.ohlc?.low,
    close: entry.ohlc?.close,
    volume: entry.volume,
    timestampMs: entry.timestamp,
  }))
}
