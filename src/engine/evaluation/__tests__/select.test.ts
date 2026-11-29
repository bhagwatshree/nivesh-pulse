import { describe, expect, it } from 'vitest'
import { NEWS_RULE, TOP_CANDIDATES, canSelect, selectStock } from '../select'
import { SelectionSchema } from '../../../lib/evaluationSchemas'
import { makeRanking } from '../__fixtures__/ledger'
import type { NewsArticle } from '../../../types'

// Wednesday 2026-12-02, 08:20 IST: before the 09:15 open.
const DATE = '2026-12-02'
const NOW = Date.parse('2026-12-02T02:50:00Z')

function article(heading: string, hoursAgo = 3): NewsArticle {
  return { heading, summary: 's', articleLink: 'https://example.test', publishedAtMs: NOW - hoursAgo * 3600 * 1000 }
}

describe('selectStock', () => {
  const ranking = makeRanking(DATE, '2026-12-01') // TCS, INFY, RELIANCE

  it('selects the top-ranked stock when no headline objects, and passes the selection schema', () => {
    const s = selectStock({ date: DATE, ranking, newsBySymbol: {}, nowMs: NOW })
    expect(SelectionSchema.safeParse(s).success).toBe(true)
    expect(s).toMatchObject({
      status: 'selected',
      symbol: 'TCS',
      rank: 1,
      newsUnavailable: false,
      rankRef: `eval:rank:${DATE}`,
    })
    expect(s.skipped).toBeUndefined()
    expect(s.generatedAt).toBe(new Date(NOW).toISOString())
  })

  it('skips a stock with a current negative headline, records why, and takes the next one', () => {
    const s = selectStock({
      date: DATE,
      ranking,
      newsBySymbol: {
        TCS: [article('TCS faces SEBI probe over disclosures')],
        INFY: [article('Infosys wins contract')],
      },
      nowMs: NOW,
    })
    expect(s).toMatchObject({ status: 'selected', symbol: 'INFY', rank: 2 })
    expect(s.skipped).toEqual([{ symbol: 'TCS', headline: 'TCS faces SEBI probe over disclosures', rule: NEWS_RULE }])
  })

  it('ignores a negative headline older than 24 hours', () => {
    const s = selectStock({
      date: DATE,
      ranking,
      newsBySymbol: { TCS: [article('TCS faces SEBI probe', 40)] },
      nowMs: NOW,
    })
    expect(s).toMatchObject({ status: 'selected', symbol: 'TCS' })
  })

  it('selects the top stock and flags news unavailable when no headlines could be read', () => {
    const s = selectStock({ date: DATE, ranking, newsBySymbol: null, nowMs: NOW })
    expect(s).toMatchObject({ status: 'selected', symbol: 'TCS', newsUnavailable: true })
  })

  it('never selects a stock that was ineligible in the ranking', () => {
    const r = makeRanking(DATE, '2026-12-01', {
      entries: [
        { symbol: 'NODATA', score: 0, scoreMax: 60, volumeZScore: 0, rank: 1, ineligibleReason: 'insufficient_data' },
        { symbol: 'INFY', score: 30, scoreMax: 60, volumeZScore: 0, rank: 2 },
      ],
    })
    expect(selectStock({ date: DATE, ranking: r, newsBySymbol: {}, nowMs: NOW })).toMatchObject({
      symbol: 'INFY',
      rank: 2,
    })
  })

  it('records none with all_candidates_skipped when every one of the top candidates is skipped', () => {
    const news = Object.fromEntries(['TCS', 'INFY', 'RELIANCE'].map((s) => [s, [article(`${s} faces SEBI probe`)]]))
    const s = selectStock({ date: DATE, ranking, newsBySymbol: news, nowMs: NOW })
    expect(SelectionSchema.safeParse(s).success).toBe(true)
    expect(s).toMatchObject({ status: 'none', reason: 'all_candidates_skipped' })
    expect(s.skipped).toHaveLength(3)
  })

  it('looks only at the top candidates (default 10)', () => {
    const entries = Array.from({ length: 12 }, (_, i) => ({
      symbol: `S${i + 1}`,
      score: 50 - i,
      scoreMax: 60,
      volumeZScore: 0,
      rank: i + 1,
    }))
    const big = makeRanking(DATE, '2026-12-01', { entries, universe: entries.map((e) => e.symbol) })
    const news = Object.fromEntries(entries.map((e) => [e.symbol, [article(`${e.symbol} faces SEBI probe`)]]))
    const s = selectStock({ date: DATE, ranking: big, newsBySymbol: news, nowMs: NOW })
    expect(TOP_CANDIDATES).toBe(10)
    expect(s.skipped).toHaveLength(10)
    expect(s).toMatchObject({ status: 'none', reason: 'all_candidates_skipped' })
  })

  it('records none with no_ranking when there is no ranking, or no eligible stock in it', () => {
    expect(selectStock({ date: DATE, ranking: null, newsBySymbol: null, nowMs: NOW })).toMatchObject({
      status: 'none',
      reason: 'no_ranking',
      newsUnavailable: true,
    })
    const none = makeRanking(DATE, '2026-12-01', {
      entries: [
        { symbol: 'X', score: 0, scoreMax: 60, volumeZScore: 0, rank: 1, ineligibleReason: 'insufficient_data' },
      ],
    })
    const s = selectStock({ date: DATE, ranking: none, newsBySymbol: {}, nowMs: NOW })
    expect(s).toMatchObject({ status: 'none', reason: 'no_ranking' })
    expect(SelectionSchema.safeParse(s).success).toBe(true)
  })
})

describe('canSelect (look-ahead guard)', () => {
  it('is true strictly before 09:15 IST of the day and false at or after the open', () => {
    expect(canSelect(DATE, Date.parse('2026-12-02T03:44:59Z'))).toBe(true)
    expect(canSelect(DATE, Date.parse('2026-12-02T03:45:00Z'))).toBe(false)
    expect(canSelect(DATE, Date.parse('2026-12-02T09:00:00Z'))).toBe(false)
  })
})
