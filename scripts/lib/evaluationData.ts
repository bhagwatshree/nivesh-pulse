// Market data for the evaluation jobs (spec 003, research R2 and R4): 5-minute intraday candles and
// overnight news from Upstox, and the day's stored session token from the proxy.
//
// Deliberately separate from scripts/run-screener-scan.ts, which this feature must not change
// (FR-015). The calls are the same ones the scan already makes. Every call has a time limit and
// every response is validated; failures carry an HTTP status only, never a body or a token.

import { mapCandleResponse } from '../../src/data/upstox/mappers'
import { UpstoxNewsSchema } from '../../src/data/upstox/schemas'
import { limitedFetch } from '../../src/lib/http'
import { parseUpstream } from '../../src/lib/validate'
import type { Candle, NewsArticle } from '../../src/types'
import { PROXY_URL } from './paperStore'
import { InternalTokenResponseSchema } from './schemas'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const upstoxFetch = limitedFetch('upstox', 8000)
const proxyFetch = limitedFetch('proxy', 10000)

/** Upstox's news call accepts at most this many instrument keys. */
export const NEWS_BATCH_LIMIT = 30

function bearer(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
}

/** Today's 5-minute bars for one instrument, oldest first. After the close this is the whole session. */
export async function fetchIntradayCandles(instrumentKey: string, accessToken: string): Promise<Candle[]> {
  const url = `https://api.upstox.com/v3/historical-candle/intraday/${encodeURIComponent(instrumentKey)}/minutes/5`
  const response = await upstoxFetch(url, { headers: bearer(accessToken) })
  if (!response.ok) throw new Error(`Upstox candles HTTP ${response.status}`)
  return mapCandleResponse(await response.json())
}

/** Headlines for up to NEWS_BATCH_LIMIT instruments (the last seven days; callers filter to 24 hours). */
export async function fetchNewsBatch(
  instrumentKeys: string[],
  accessToken: string,
): Promise<Record<string, NewsArticle[]>> {
  if (instrumentKeys.length > NEWS_BATCH_LIMIT)
    throw new Error(`Upstox news takes at most ${NEWS_BATCH_LIMIT} instrument keys per call`)
  const params = new URLSearchParams({ category: 'instrument_keys', instrument_keys: instrumentKeys.join(',') })
  const response = await upstoxFetch(`https://api.upstox.com/v2/news?${params.toString()}`, {
    headers: bearer(accessToken),
  })
  if (!response.ok) throw new Error(`Upstox news HTTP ${response.status}`)
  return mapNewsResponse(await response.json())
}

/** Validates an Upstox news response and maps it to the app's article shape, keyed by instrument key. */
export function mapNewsResponse(json: unknown): Record<string, NewsArticle[]> {
  const body = parseUpstream(UpstoxNewsSchema, json, 'upstream.upstox.news')
  const out: Record<string, NewsArticle[]> = {}
  for (const [instrumentKey, articles] of Object.entries(body.data ?? {})) {
    out[instrumentKey] = articles.map((article) => ({
      heading: article.heading,
      summary: article.summary,
      articleLink: article.article_link,
      publishedAtMs: article.published_time,
    }))
  }
  return out
}

/** Headlines for any number of instruments, in as many calls as needed. */
export async function fetchNews(instrumentKeys: string[], accessToken: string): Promise<Record<string, NewsArticle[]>> {
  const merged: Record<string, NewsArticle[]> = {}
  for (let i = 0; i < instrumentKeys.length; i += NEWS_BATCH_LIMIT) {
    Object.assign(merged, await fetchNewsBatch(instrumentKeys.slice(i, i + NEWS_BATCH_LIMIT), accessToken))
  }
  return merged
}

/**
 * The day's stored Upstox token, or null when none is stored. The evaluation reads Upstox only: a day on
 * which only a Groww token is stored is treated like a day with no token (plan R2, analysis D1), and
 * the job records "data unavailable" instead of guessing.
 */
export async function fetchUpstoxToken(secret: string): Promise<{ accessToken: string; obtainedAt?: number } | null> {
  const response = await proxyFetch(`${PROXY_URL}/internal/token`, { headers: { Authorization: `Bearer ${secret}` } })
  if (!response.ok) throw new Error(`Failed to fetch the stored token: HTTP ${response.status}`)
  const body = parseUpstream(InternalTokenResponseSchema, await response.json(), 'proxy.internal.token')
  if (body.provider !== 'upstox' || !body.accessToken) return null
  return { accessToken: body.accessToken, obtainedAt: body.obtainedAt }
}
