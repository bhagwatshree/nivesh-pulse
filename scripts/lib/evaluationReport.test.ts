import { describe, expect, it, vi } from 'vitest'
import { makeClosedDay, makePolicy, makeTradeDay } from '../../src/engine/evaluation/__fixtures__/ledger'
import { ZERO_SET, base100, tradeOf, zeroPolicy } from '../../src/engine/evaluation/__tests__/fixtures/trades100'
import { RATE_SETS } from '../../src/engine/evaluation/policy'
import type { DayRecord, LedgerResponse, PolicyEntry } from '../../src/lib/evaluationSchemas'
import { FALLBACK_LINE, buildEvaluationSection, evaluationSectionOrFallback } from './evaluationReport'

const DATE = '2026-12-02'
const ledgerOf = (days: DayRecord[], policy: PolicyEntry[] = [makePolicy('2026-12-01')]): LedgerResponse => ({
  policy: policy.map((record) => ({ record, sha256: 'h' })),
  records: days.map((record) => ({ kind: 'trade' as const, date: record.date, record, sha256: 'h' })),
})
const section = (days: DayRecord[], policy?: PolicyEntry[]) =>
  buildEvaluationSection({ ledger: ledgerOf(days, policy), date: DATE })

describe('evaluation section of the daily report (FR-013)', () => {
  it('shows a trade that ended at the close, with its net', () => {
    const html = section([makeTradeDay(DATE)])
    expect(html).toContain('TCS: bought 2 at 3003.00, sold at 3056.94 (at the close)')
    expect(html).toContain('net ₹84.27')
  })

  it('shows a trade that ended at the stop', () => {
    const day = makeTradeDay(DATE)
    if (day.trade) day.trade.endedBy = 'stop'
    expect(section([day])).toContain('(stop hit)')
  })

  it('shows the reason for a no-trade day in words', () => {
    const html = section([
      { date: DATE, kind: 'no_trade', reason: 'price_above_allocation', settledAt: `${DATE}T10:20:00Z` },
    ])
    expect(html).toContain('No trade today: one share cost more than the allocation.')
  })

  it('says so on a closed day, and when no record exists yet', () => {
    expect(section([makeClosedDay(DATE)])).toContain('exchange was closed')
    expect(section([])).toContain('No evaluation record for today yet.')
  })

  it('shows the running net result and the completed-trade count out of 100', () => {
    const html = buildEvaluationSection({
      ledger: ledgerOf(base100(), [zeroPolicy()]),
      date: '2027-01-04',
      rateSets: [...RATE_SETS, ZERO_SET],
    })
    expect(html).toContain('₹1,700.00')
    expect(html).toContain('100 of 100')
    expect(html).toContain('Pass')
    expect(html).not.toContain('Provisional')
  })

  it('labels a result provisional while the rates are unverified', () => {
    expect(section([makeTradeDay(DATE)])).toContain('Provisional')
  })

  it('counts a partial run as not yet decided', () => {
    const html = buildEvaluationSection({
      ledger: ledgerOf([tradeOf(1, 20)], [zeroPolicy()]),
      date: '2027-01-04',
      rateSets: [...RATE_SETS, ZERO_SET],
    })
    expect(html).toContain('1 of 100')
    expect(html).toContain('Not yet decided')
  })

  it('escapes anything it prints from a record', () => {
    const day = makeTradeDay(DATE)
    if (day.trade) day.trade.symbol = '<img src=x>'
    expect(section([day])).not.toContain('<img')
  })

  it('reports a recalculation when trades were settled under another rate set than the current one', () => {
    const emit = vi.fn()
    buildEvaluationSection({
      ledger: ledgerOf(
        [makeTradeDay(DATE)],
        [makePolicy('2026-12-01'), makePolicy('2027-02-01', { rateSetId: 'zero' })],
      ),
      date: DATE,
      rateSets: [...RATE_SETS, ZERO_SET],
      emit,
    })
    expect(emit).toHaveBeenCalledWith('evaluation.costs_recalculated', { days: 1, rateSetId: 'zero' })
  })
})

describe('evaluationSectionOrFallback (FR-015)', () => {
  it('gives the fallback line and does not throw when the ledger cannot be loaded', async () => {
    const html = await evaluationSectionOrFallback(async () => {
      throw new Error('HTTP 500 secret-detail')
    }, DATE)
    expect(html).toContain(FALLBACK_LINE)
    expect(html).not.toContain('secret-detail')
  })

  it('builds the section when the ledger loads', async () => {
    const html = await evaluationSectionOrFallback(async () => ledgerOf([makeTradeDay(DATE)]), DATE)
    expect(html).toContain('Six-month evaluation')
  })
})
