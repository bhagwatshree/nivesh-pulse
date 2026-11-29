import { describe, expect, it } from 'vitest'
import { RANK_TIEBREAK, buildRanking } from '../rank'
import { RankingSchema } from '../../../lib/evaluationSchemas'
import { walkCandles } from '../__fixtures__/candles'
import type { TechnicalScore } from '../../technicals'

const BASE = { date: '2026-12-02', basedOnDate: '2026-12-01', generatedAt: '2026-12-01T10:40:00Z' }

/** A fake scorer so ties and tiebreaks can be tested exactly. */
function fakeScore(total: number, volumeZScore: number): TechnicalScore {
  return {
    total,
    maxTotal: 60,
    trendVwap: 0,
    momentum: 0,
    volume: 0,
    rsi: 50,
    emaFast: 0,
    emaSlow: 0,
    vwap: 0,
    volumeZScore,
    lastClose: 0,
  }
}

describe('buildRanking', () => {
  it('ranks stronger setups first using the existing technical score, and passes the ranking schema', () => {
    const ranking = buildRanking({
      ...BASE,
      universe: ['DOWN', 'UP', 'FLAT'],
      candlesBySymbol: {
        UP: walkCandles(75, 3000, 3090),
        FLAT: walkCandles(75, 3000, 3000),
        DOWN: walkCandles(75, 3000, 2910),
      },
    })
    expect(RankingSchema.safeParse(ranking).success).toBe(true)
    expect(ranking.entries.map((e) => e.symbol)).toEqual(['UP', 'FLAT', 'DOWN'])
    expect(ranking.entries.map((e) => e.rank)).toEqual([1, 2, 3])
    expect(ranking.universe).toEqual(['DOWN', 'UP', 'FLAT'])
    expect(ranking.tiebreak).toBe(RANK_TIEBREAK)
    expect(ranking.date).toBe('2026-12-02')
    expect(ranking.basedOnDate).toBe('2026-12-01')
  })

  it('breaks a score tie by the higher volume z-score, then by symbol A to Z', () => {
    const scores: Record<string, TechnicalScore> = {
      B: fakeScore(40, 1),
      A: fakeScore(40, 1),
      C: fakeScore(40, 2),
      D: fakeScore(30, 9),
    }
    // One distinct array per symbol, so the fake scorer can tell which symbol it was asked about.
    const candlesBySymbol = Object.fromEntries(
      Object.keys(scores).map((s, i) => [s, walkCandles(20, 100 + i, 100 + i)]),
    )
    const symbolOf = (candles: unknown) =>
      Object.keys(candlesBySymbol).find((s) => candlesBySymbol[s] === candles) as string

    const ranking = buildRanking({
      ...BASE,
      universe: ['B', 'A', 'C', 'D'],
      candlesBySymbol,
      scoreFn: (candles) => scores[symbolOf(candles)],
    })
    expect(ranking.entries.map((e) => e.symbol)).toEqual(['C', 'A', 'B', 'D'])
  })

  it('lists a symbol with too little data after every eligible one and never gives it a score', () => {
    const ranking = buildRanking({
      ...BASE,
      universe: ['NODATA', 'SHORT', 'GOOD'],
      candlesBySymbol: { GOOD: walkCandles(75, 3000, 3030), SHORT: walkCandles(10, 3000, 3010) },
    })
    expect(ranking.entries.map((e) => e.symbol)).toEqual(['GOOD', 'NODATA', 'SHORT'])
    const [good, nodata, short] = ranking.entries
    expect(good.ineligibleReason).toBeUndefined()
    expect(nodata).toMatchObject({ ineligibleReason: 'insufficient_data', score: 0 })
    expect(short).toMatchObject({ ineligibleReason: 'insufficient_data' })
    expect(ranking.entries.map((e) => e.rank)).toEqual([1, 2, 3])
  })

  it('gives the same output for the same input (repeatable)', () => {
    const input = {
      ...BASE,
      universe: ['UP', 'FLAT'],
      candlesBySymbol: { UP: walkCandles(75, 3000, 3090), FLAT: walkCandles(75, 3000, 3000) },
    }
    expect(buildRanking(input)).toEqual(buildRanking(input))
  })

  it('records every symbol it considered, even ones it could not score', () => {
    const ranking = buildRanking({ ...BASE, universe: ['X', 'Y'], candlesBySymbol: {} })
    expect(ranking.universe).toEqual(['X', 'Y'])
    expect(ranking.entries).toHaveLength(2)
  })
})
