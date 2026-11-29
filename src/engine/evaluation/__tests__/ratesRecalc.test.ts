import { describe, expect, it } from 'vitest'
import { makePolicy, makeTradeDay } from '../__fixtures__/ledger'
import { PAPER_COST_RATES } from '../../costs'
import { buildDayDetail } from '../dayDetail'
import { RATE_SETS, getRateSet, isProvisional, type CostRateSet } from '../policy'
import { buildScorecard } from '../scorecard'

// A verified set that charges nothing, so the recalculated net is easy to check by hand: net = gross.
const VERIFIED: CostRateSet = {
  id: 'verified-2027-01',
  asOf: '2027-01-02',
  verified: true,
  rates: {
    ...PAPER_COST_RATES,
    brokeragePerOrder: 0,
    brokerageCapPct: 0,
    sttSellPct: 0,
    exchangeTxnPct: 0,
    sebiFeesPct: 0,
    gstPct: 0,
    stampDutyBuyPct: 0,
  },
}
const sets = [...RATE_SETS, VERIFIED]
const DAYS = ['2026-12-02', '2026-12-03', '2026-12-04'].map((d) => makeTradeDay(d))
const before = [makePolicy('2026-12-01')]
const after = [...before, makePolicy('2027-01-05', { rateSetId: VERIFIED.id, reason: 'recorded real rates' })]

describe('recording real rates (US5, FR-012, SC-006)', () => {
  it('flags the scorecard provisional under the shipped set', () => {
    expect(isProvisional(RATE_SETS[0].id)).toBe(true)
    expect(buildScorecard({ days: DAYS, policy: before, rateSets: sets }).provisional).toBe(true)
  })

  it('recomputes every earlier day from the stored fills and clears the flag once a verified set is current', () => {
    const was = buildScorecard({ days: DAYS, policy: before, rateSets: sets })
    const now = buildScorecard({ days: DAYS, policy: after, rateSets: sets })
    expect(now.provisional).toBe(false)
    // Zero charges: each day nets its gross (107.88), three days.
    expect(now.net.amount).toBe(323.64)
    expect(now.net.amount).not.toBe(was.net.amount)
    expect(now.tradesCompleted).toBe(3)
  })

  it('shows the recomputed costs beside the first-reported ones on a day detail', () => {
    const d = buildDayDetail({
      date: '2026-12-02',
      days: DAYS,
      selections: [],
      rankings: [],
      policy: after,
      rateSets: sets,
    })
    expect(d.trade?.costsAsSettled.provisional).toBe(true)
    expect(d.trade?.costsCurrent?.provisional).toBe(false)
    expect(d.trade?.costsCurrent?.costs.total).toBe(0)
    expect(d.trade?.costsDiffer).toBe(true)
  })

  it('leaves the stored settlement breakdown untouched', () => {
    const snapshot = JSON.stringify(DAYS)
    buildScorecard({ days: DAYS, policy: after, rateSets: sets })
    buildDayDetail({ date: '2026-12-02', days: DAYS, selections: [], rankings: [], policy: after, rateSets: sets })
    expect(JSON.stringify(DAYS)).toBe(snapshot)
    expect(DAYS[0].trade?.costs.total).toBe(23.61)
  })

  it('knows the sets by id, and an unknown id counts as provisional', () => {
    expect(getRateSet(VERIFIED.id, sets)).toBe(VERIFIED)
    expect(getRateSet('nope', sets)).toBeUndefined()
    expect(isProvisional('nope', sets)).toBe(true)
  })
})
