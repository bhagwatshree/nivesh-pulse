// Choosing the day's stock before the open (spec 003 FR-001, research R4). Pure: no network, no clock.
//
// Walk the ranking from the top; skip a stock whose last-24-hour headlines match the paper trader's
// existing negative-news rule; take the first stock not skipped. If headlines could not be read, take
// the top stock and say so, never block the day on missing news.

import type { Ranking, Selection } from '../../lib/evaluationSchemas'
import type { NewsArticle } from '../../types'
import { newsVeto } from '../paperTrader'
import { isBeforeOpen } from './calendar'

/** How many of the best-ranked stocks are checked for news before giving up. */
export const TOP_CANDIDATES = 10

/** The name stored with a skip: the existing keyword rule, last 24 hours. */
export const NEWS_RULE = 'negative-news-keywords-24h'

export interface SelectInput {
  date: string
  /** The ranking for `date`, or null if none exists and none could be built. */
  ranking: Ranking | null
  /** Headlines per symbol, or null when the news could not be read. */
  newsBySymbol: Record<string, NewsArticle[]> | null
  /** When the selection is made. */
  nowMs: number
}

/** True only strictly before 09:15 IST of `date`: a selection made later is refused by the proxy. */
export function canSelect(date: string, nowMs: number): boolean {
  return isBeforeOpen(date, new Date(nowMs).toISOString())
}

export function selectStock(input: SelectInput): Selection {
  const generatedAt = new Date(input.nowMs).toISOString()
  const newsUnavailable = input.newsBySymbol === null
  const base = { date: input.date, newsUnavailable, generatedAt }

  const eligible = (input.ranking?.entries ?? [])
    .filter((entry) => entry.ineligibleReason === undefined)
    .sort((a, b) => a.rank - b.rank)
  if (!input.ranking || eligible.length === 0) return { ...base, status: 'none', reason: 'no_ranking' }

  const skipped: NonNullable<Selection['skipped']> = []
  for (const entry of eligible.slice(0, TOP_CANDIDATES)) {
    const headline = input.newsBySymbol ? newsVeto(input.newsBySymbol[entry.symbol], input.nowMs) : null
    if (headline !== null) {
      skipped.push({ symbol: entry.symbol, headline, rule: NEWS_RULE })
      continue
    }
    return {
      ...base,
      status: 'selected',
      symbol: entry.symbol,
      rank: entry.rank,
      ...(skipped.length > 0 ? { skipped } : {}),
      rankRef: `eval:rank:${input.date}`,
    }
  }
  return { ...base, status: 'none', reason: 'all_candidates_skipped', skipped }
}
