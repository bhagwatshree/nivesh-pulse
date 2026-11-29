// Synthetic evaluation records for tests. No real prices, tokens or account data.

import type { DayRecord, PolicyEntry, Ranking, Selection } from '../../../lib/evaluationSchemas'

export function makePolicy(effectiveFrom = '2026-12-01', overrides: Partial<PolicyEntry> = {}): PolicyEntry {
  return {
    effectiveFrom,
    reason: 'evaluation start',
    capital: 20000,
    positionFraction: 0.4,
    stopFraction: 0.02,
    slippageBps: 10,
    minTrades: 100,
    maxDayLossFraction: 0.01,
    maxDrawdownFraction: 0.05,
    rateSetId: 'provisional-2026-11',
    ...overrides,
  }
}

export function makeRanking(date: string, basedOnDate: string, overrides: Partial<Ranking> = {}): Ranking {
  return {
    date,
    basedOnDate,
    generatedAt: `${basedOnDate}T10:40:00Z`, // 16:10 IST on the previous trading day
    universe: ['TCS', 'INFY', 'RELIANCE'],
    entries: [
      { symbol: 'TCS', score: 41, scoreMax: 60, volumeZScore: 1.2, rank: 1 },
      { symbol: 'INFY', score: 33, scoreMax: 60, volumeZScore: 0.4, rank: 2 },
      { symbol: 'RELIANCE', score: 20, scoreMax: 60, volumeZScore: -0.1, rank: 3 },
    ],
    tiebreak: 'volumeZ-then-symbol',
    ...overrides,
  }
}

export function makeSelection(date: string, symbol = 'TCS', overrides: Partial<Selection> = {}): Selection {
  return {
    date,
    status: 'selected',
    symbol,
    rank: 1,
    newsUnavailable: true,
    generatedAt: `${date}T02:50:00Z`, // 08:20 IST, before the 09:15 open
    rankRef: `eval:rank:${date}`,
    ...overrides,
  }
}

export function makeTradeDay(date: string, symbol = 'TCS', overrides: Partial<DayRecord> = {}): DayRecord {
  return {
    date,
    kind: 'trade',
    trade: {
      symbol,
      quantity: 2,
      entryBar: '09:15',
      exitBar: '15:25',
      entryPriceRaw: 3000,
      entryPrice: 3003,
      exitPriceRaw: 3060,
      exitPrice: 3056.94,
      stopPrice: 2942.94,
      endedBy: 'close',
      rateSetId: 'provisional-2026-11',
      slippageBps: 10,
      costs: {
        brokerage: 8,
        stt: 1.5,
        exchangeTxn: 0.4,
        sebiFees: 0.01,
        gst: 1.5,
        stampDuty: 0.2,
        slippage: 12,
        total: 23.61,
      },
      gross: 107.88,
      net: 84.27,
    },
    index: { open: 25000, close: 25100, openBar: '09:15', closeBar: '15:25' },
    settledAt: `${date}T10:20:00Z`, // 15:50 IST
    ...overrides,
  }
}

export function makeClosedDay(date: string): DayRecord {
  return { date, kind: 'closed', settledAt: `${date}T10:20:00Z` }
}

/** A copy of `value` without `key` (for "missing required field" tests). */
export function omit<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const copy = { ...value }
  delete copy[key]
  return copy
}
