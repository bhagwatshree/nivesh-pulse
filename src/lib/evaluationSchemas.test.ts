import { describe, expect, it } from 'vitest'
import {
  DayRecordSchema,
  LedgerResponseSchema,
  PolicyEntrySchema,
  RankingSchema,
  SelectionSchema,
} from './evaluationSchemas'
import { summarizeIssues } from './validate'
import {
  makeClosedDay,
  makePolicy,
  makeRanking,
  makeSelection,
  makeTradeDay,
  omit,
} from '../engine/evaluation/__fixtures__/ledger'

// Boundary: every evaluation record accepts a valid fixture, rejects a missing field and a
// wrong type, tolerates unknown extra fields, and reports paths and codes only.

describe('policy entry', () => {
  it('accepts the defaults and tolerates extra fields', () => {
    expect(PolicyEntrySchema.safeParse({ ...makePolicy(), futureField: 1 }).success).toBe(true)
  })

  it.each([
    ['empty reason', { reason: '' }],
    ['reason over 300 characters', { reason: 'x'.repeat(301) }],
    ['zero capital', { capital: 0 }],
    ['position fraction above 1', { positionFraction: 1.2 }],
    ['stop fraction of 1', { stopFraction: 1 }],
    ['negative slippage', { slippageBps: -1 }],
    ['fractional trade count', { minTrades: 99.5 }],
    ['impossible date', { effectiveFrom: '2026-02-30' }],
    ['wrong type', { capital: '20000' }],
  ])('rejects %s', (_name, patch) => {
    expect(PolicyEntrySchema.safeParse({ ...makePolicy(), ...patch }).success).toBe(false)
  })

  it('rejects a missing required field', () => {
    expect(PolicyEntrySchema.safeParse(omit(makePolicy(), 'reason')).success).toBe(false)
  })
})

describe('ranking', () => {
  it('accepts a valid ranking', () => {
    expect(RankingSchema.safeParse(makeRanking('2026-12-02', '2026-12-01')).success).toBe(true)
  })

  it('rejects a basis day that is not earlier than the ranked day', () => {
    const r = RankingSchema.safeParse(makeRanking('2026-12-02', '2026-12-02'))
    expect(r.success).toBe(false)
  })

  it('rejects an empty universe and more than 60 symbols', () => {
    expect(RankingSchema.safeParse(makeRanking('2026-12-02', '2026-12-01', { universe: [] })).success).toBe(false)
    const many = Array.from({ length: 61 }, (_, i) => `S${i}`)
    expect(RankingSchema.safeParse(makeRanking('2026-12-02', '2026-12-01', { universe: many })).success).toBe(false)
  })
})

describe('selection', () => {
  it('accepts a selected stock and a none status with a reason', () => {
    expect(SelectionSchema.safeParse(makeSelection('2026-12-02')).success).toBe(true)
    const none = {
      date: '2026-12-02',
      status: 'none',
      reason: 'no_ranking',
      newsUnavailable: true,
      generatedAt: '2026-12-02T02:50:00Z',
    }
    expect(SelectionSchema.safeParse(none).success).toBe(true)
  })

  it('requires symbol, rank and rankRef when selected, and a reason when none', () => {
    expect(SelectionSchema.safeParse(omit(makeSelection('2026-12-02'), 'symbol')).success).toBe(false)
    const none = { date: '2026-12-02', status: 'none', newsUnavailable: false, generatedAt: '2026-12-02T02:50:00Z' }
    expect(SelectionSchema.safeParse(none).success).toBe(false)
  })

  it('rejects a wrong type for newsUnavailable', () => {
    expect(SelectionSchema.safeParse({ ...makeSelection('2026-12-02'), newsUnavailable: 'yes' }).success).toBe(false)
  })
})

describe('day record', () => {
  it('accepts a trade day, a closed day and a no-trade day with a reason', () => {
    expect(DayRecordSchema.safeParse(makeTradeDay('2026-12-02')).success).toBe(true)
    expect(DayRecordSchema.safeParse(makeClosedDay('2026-12-03')).success).toBe(true)
    const noTrade = {
      date: '2026-12-04',
      kind: 'no_trade',
      reason: 'data_unavailable',
      settledAt: '2026-12-04T10:20:00Z',
    }
    expect(DayRecordSchema.safeParse(noTrade).success).toBe(true)
  })

  it('requires the trade and index for a trade day and a reason for a no-trade day', () => {
    expect(DayRecordSchema.safeParse(omit(makeTradeDay('2026-12-02'), 'trade')).success).toBe(false)
    expect(
      DayRecordSchema.safeParse({ date: '2026-12-04', kind: 'no_trade', settledAt: '2026-12-04T10:20:00Z' }).success,
    ).toBe(false)
  })

  it('rejects a trade whose gross minus costs does not equal net (SC-003)', () => {
    const day = makeTradeDay('2026-12-02')
    const bad = { ...day, trade: { ...day.trade!, net: day.trade!.net + 1 } }
    const r = DayRecordSchema.safeParse(bad)
    expect(r.success).toBe(false)
  })

  it('rejects fractional shares and a non-time bar', () => {
    const day = makeTradeDay('2026-12-02')
    expect(DayRecordSchema.safeParse({ ...day, trade: { ...day.trade!, quantity: 1.5 } }).success).toBe(false)
    expect(DayRecordSchema.safeParse({ ...day, trade: { ...day.trade!, entryBar: '9:15' } }).success).toBe(false)
  })

  it('reports paths and codes only, never values', () => {
    const r = DayRecordSchema.safeParse({ ...makeTradeDay('2026-12-02'), settledAt: 'SENTINEL-NOT-A-TIME' })
    expect(r.success).toBe(false)
    if (!r.success) expect(JSON.stringify(summarizeIssues(r.error))).not.toContain('SENTINEL')
  })
})

describe('ledger response', () => {
  it('accepts policy and records with optional hashes and rejects an unknown kind', () => {
    const ok = {
      policy: [{ record: makePolicy(), sha256: 'abc' }],
      records: [{ kind: 'trade', date: '2026-12-02', record: makeTradeDay('2026-12-02'), sha256: null }],
    }
    expect(LedgerResponseSchema.safeParse(ok).success).toBe(true)
    const bad = { policy: [], records: [{ kind: 'other', date: '2026-12-02', record: {}, sha256: null }] }
    expect(LedgerResponseSchema.safeParse(bad).success).toBe(false)
  })
})
