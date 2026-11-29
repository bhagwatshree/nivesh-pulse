// Ranking of the Nifty 50 for the next trading day (spec 003, research R3). Pure: no network, no clock.
//
// The ranking uses only the completed candles of the basis day (the day that has just ended) and the
// existing technical score, so nothing from the day it is used for can leak in (FR-001).

import type { Ranking } from '../../lib/evaluationSchemas'
import type { Candle } from '../../types'
import { computeTechnicalScore, TECHNICAL_SCORE_MAX, type TechnicalScore } from '../technicals'

export const RANK_TIEBREAK = 'volumeZ-then-symbol'

export interface RankInput {
  /** The trading day the ranking is for. */
  date: string
  /** The completed day whose candles were used; earlier than `date`. */
  basedOnDate: string
  /** When the ranking was made; must be before the open of `date`. */
  generatedAt: string
  /** Every symbol considered. */
  universe: string[]
  /** The basis day's 5-minute candles per symbol; a missing or short list makes the symbol ineligible. */
  candlesBySymbol: Record<string, Candle[] | undefined>
  /** Replaceable for tests; defaults to the app's own technical score. */
  scoreFn?: (candles: Candle[]) => TechnicalScore | null
}

type Row = {
  symbol: string
  score: number
  scoreMax: number
  volumeZScore: number
  ineligibleReason?: string
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function buildRanking(input: RankInput): Ranking {
  const scoreFn = input.scoreFn ?? computeTechnicalScore

  const eligible: Row[] = []
  const ineligible: Row[] = []
  for (const symbol of input.universe) {
    const candles = input.candlesBySymbol[symbol]
    const result = candles ? scoreFn(candles) : null
    if (result) {
      eligible.push({
        symbol,
        score: round2(result.total),
        scoreMax: result.maxTotal,
        volumeZScore: round2(result.volumeZScore),
      })
    } else {
      ineligible.push({
        symbol,
        score: 0,
        scoreMax: TECHNICAL_SCORE_MAX,
        volumeZScore: 0,
        ineligibleReason: 'insufficient_data',
      })
    }
  }

  // Higher score first; ties by the higher volume z-score; then by symbol A to Z.
  eligible.sort(
    (a, b) =>
      b.score - a.score || b.volumeZScore - a.volumeZScore || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0),
  )
  ineligible.sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0))

  return {
    date: input.date,
    basedOnDate: input.basedOnDate,
    generatedAt: input.generatedAt,
    universe: [...input.universe],
    entries: [...eligible, ...ineligible].map((row, index) => ({ ...row, rank: index + 1 })),
    tiebreak: RANK_TIEBREAK,
  }
}
