import { describe, expect, it } from 'vitest'
import { makeClosedDay, makePolicy, makeRanking, makeSelection, makeTradeDay } from '../__fixtures__/ledger'
import { buildDayDetail, listDays } from '../dayDetail'
import { PROVISIONAL_RATE_SET_ID, RATE_SETS, type CostRateSet } from '../policy'
import { PAPER_COST_RATES } from '../../costs'

const DATE = '2026-12-02'
const policy = [makePolicy('2026-12-01')]

const base = (over: Partial<Parameters<typeof buildDayDetail>[0]> = {}) => ({
  date: DATE,
  days: [makeTradeDay(DATE)],
  selections: [makeSelection(DATE)],
  rankings: [makeRanking(DATE, '2026-12-01')],
  policy,
  ...over,
})

describe('buildDayDetail (FR-016, SC-006)', () => {
  it('shows the full ranking, the selection time and the fill prices of a trade day', () => {
    const d = buildDayDetail(base())
    expect(d.status).toBe('trade')
    expect(d.statusText).toBe('Trade completed')
    expect(d.ranking?.entries).toHaveLength(3)
    expect(d.ranking?.generatedAt).toBe('2026-12-01T10:40:00Z')
    expect(d.selection?.generatedAt).toBe(`${DATE}T02:50:00Z`)
    expect(d.trade).toMatchObject({ entryPrice: 3003, exitPrice: 3056.94, entryPriceRaw: 3000, endedBy: 'close' })
    expect(d.index).toMatchObject({ open: 25000, close: 25100 })
  })

  it('lists each skipped stock with its headline and the rule that matched', () => {
    const d = buildDayDetail(
      base({
        selections: [
          makeSelection(DATE, 'INFY', {
            rank: 2,
            newsUnavailable: false,
            skipped: [{ symbol: 'TCS', headline: 'TCS faces probe', rule: 'negative-news-keywords-24h' }],
          }),
        ],
      }),
    )
    expect(d.selection?.skipped).toEqual([
      { symbol: 'TCS', headline: 'TCS faces probe', rule: 'negative-news-keywords-24h' },
    ])
    expect(d.selection?.newsUnavailable).toBe(false)
  })

  it('carries the newsUnavailable flag through', () => {
    expect(buildDayDetail(base()).selection?.newsUnavailable).toBe(true)
  })

  it('shows the costs as first reported beside the costs recomputed now, each labelled provisional', () => {
    const d = buildDayDetail(base())
    expect(d.trade?.costsAsSettled.costs.total).toBe(23.61)
    expect(d.trade?.costsAsSettled.provisional).toBe(true)
    expect(d.trade?.costsCurrent?.provisional).toBe(true)
    expect(d.trade?.costsCurrent?.rateSetId).toBe(PROVISIONAL_RATE_SET_ID)
    expect(d.trade?.costsCurrent?.net).toBeCloseTo(107.88 - (d.trade?.costsCurrent?.costs.total ?? 0), 2)
  })

  it('keeps the first-reported costs intact and flags a difference when real rates are recorded later', () => {
    const verified: CostRateSet = {
      id: 'verified-2027-01',
      asOf: '2027-01-02',
      verified: true,
      rates: { ...PAPER_COST_RATES, brokeragePerOrder: 0 },
    }
    const d = buildDayDetail(
      base({
        policy: [makePolicy('2026-12-01'), makePolicy('2027-01-05', { rateSetId: 'verified-2027-01' })],
        rateSets: [...RATE_SETS, verified],
      }),
    )
    expect(d.trade?.costsAsSettled.costs.total).toBe(23.61)
    expect(d.trade?.costsAsSettled.provisional).toBe(true)
    expect(d.trade?.costsCurrent?.rateSetId).toBe('verified-2027-01')
    expect(d.trade?.costsCurrent?.provisional).toBe(false)
    expect(d.trade?.costsDiffer).toBe(true)
  })

  it('has no current costs when the policy names a rate set this build does not know', () => {
    const d = buildDayDetail(base({ policy: [makePolicy('2026-12-01', { rateSetId: 'unknown-set' })] }))
    expect(d.trade?.costsCurrent).toBeNull()
    expect(d.trade?.costsDiffer).toBe(false)
  })

  it('reports a no-trade day with its reason and no trade block', () => {
    const d = buildDayDetail(
      base({
        days: [{ date: DATE, kind: 'no_trade', reason: 'price_above_allocation', settledAt: `${DATE}T10:20:00Z` }],
      }),
    )
    expect(d.status).toBe('no_trade')
    expect(d.noTradeReason).toBe('price_above_allocation')
    expect(d.trade).toBeNull()
  })

  it('reports a closed day', () => {
    const d = buildDayDetail(base({ days: [makeClosedDay(DATE)], selections: [], rankings: [] }))
    expect(d.status).toBe('closed')
    expect(d.statusText).toBe('Exchange closed')
  })

  it('reports a day with only a selection, only a ranking, a "none" selection, and nothing', () => {
    const sel = buildDayDetail(base({ days: [], rankings: [] }))
    expect(sel.status).toBe('selected')
    const rank = buildDayDetail(base({ days: [], selections: [] }))
    expect(rank.status).toBe('ranked')
    const none = buildDayDetail(
      base({
        days: [],
        selections: [makeSelection(DATE, 'TCS', { status: 'none', reason: 'no_ranking', symbol: undefined })],
      }),
    )
    expect(none.status).toBe('no_selection')
    expect(none.selection?.reason).toBe('no_ranking')
    const nothing = buildDayDetail(base({ days: [], selections: [], rankings: [] }))
    expect(nothing.status).toBe('unknown')
    expect(nothing.ranking).toBeNull()
  })

  it('does not show a ranking made for a different day', () => {
    const d = buildDayDetail(base({ rankings: [makeRanking('2026-12-03', DATE)] }))
    expect(d.ranking).toBeNull()
  })
})

describe('listDays', () => {
  it('lists every date that has any record, once each, newest first', () => {
    const dates = listDays({
      days: [makeTradeDay('2026-12-02'), makeClosedDay('2026-12-04')],
      selections: [makeSelection('2026-12-02'), makeSelection('2026-12-03')],
      rankings: [makeRanking('2026-12-05', '2026-12-04')],
    })
    expect(dates).toEqual(['2026-12-05', '2026-12-04', '2026-12-03', '2026-12-02'])
  })
})
