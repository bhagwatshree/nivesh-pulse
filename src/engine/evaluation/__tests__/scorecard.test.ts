import { describe, expect, it } from 'vitest'
import { makeClosedDay, makeTradeDay } from '../__fixtures__/ledger'
import { buildScorecard, type Scorecard } from '../scorecard'
import { RATE_SETS } from '../policy'
import { ZERO_SET, base100, baseGross, dayN, tradeOf, zeroPolicy } from './fixtures/trades100'

const sets = [...RATE_SETS, ZERO_SET]
const card = (days = base100(), policy = [zeroPolicy()]) => buildScorecard({ days, policy, rateSets: sets })
const status = (s: Scorecard, id: string) => s.criteria.find((c) => c.id === id)?.status

describe('scorecard against the hand-computed 100-trade fixture', () => {
  it('passes with every figure matching the hand calculation', () => {
    const s = card()
    expect(s.tradesCompleted).toBe(100)
    expect(s.remainingTrades).toBe(0)
    expect(s.net.amount).toBe(1700)
    expect(s.net.fraction).toBeCloseTo(0.085, 6)
    expect(s.worstDay).toMatchObject({ amount: -10 })
    expect(s.worstDay?.fraction).toBeCloseTo(0.0005, 6)
    expect(s.drawdown.amount).toBe(10)
    expect(s.drawdown.fraction).toBeCloseTo(0.0005, 6)
    expect(s.index.comparison).toBe(10)
    expect(s.criteria.map((c) => c.status)).toEqual(['met', 'met', 'met', 'met', 'met'])
    expect(s.verdict).toBe('pass')
  })

  it('is not_yet below 100 trades and says how many remain', () => {
    const s = card(base100().slice(0, 99))
    expect(s.tradesCompleted).toBe(99)
    expect(s.remainingTrades).toBe(1)
    expect(status(s, 'trades')).toBe('not_yet')
    expect(status(s, 'net')).toBe('not_yet')
    expect(s.verdict).toBe('not_yet')
  })

  it('has no trades and no figures on an empty ledger', () => {
    const s = card([])
    expect(s.tradesCompleted).toBe(0)
    expect(s.remainingTrades).toBe(100)
    expect(s.worstDay).toBeNull()
    expect(s.verdict).toBe('not_yet')
  })

  it('fails on a net result of zero or less at 100 trades', () => {
    const losing = Array.from({ length: 100 }, (_, i) => tradeOf(i + 1, -1))
    const s = card(losing)
    expect(s.net.amount).toBe(-100)
    expect(status(s, 'net')).toBe('failed')
    expect(s.verdict).toBe('fail')
  })

  it('fails on a worst day over 1% of capital (300 is 1.5%)', () => {
    const days = base100()
    days[49] = tradeOf(50, -300)
    const s = card(days)
    expect(s.worstDay).toMatchObject({ date: dayN(50), amount: -300 })
    expect(status(s, 'worst_day')).toBe('failed')
    expect(s.verdict).toBe('fail')
  })

  it('shows an early breach before the 100th trade', () => {
    const days = base100().slice(0, 20)
    days[4] = tradeOf(5, -300)
    const s = card(days)
    expect(s.tradesCompleted).toBe(20)
    expect(status(s, 'worst_day')).toBe('failed')
    expect(status(s, 'drawdown')).toBe('not_yet')
    expect(s.verdict).toBe('fail')
  })

  it('treats a day exactly at the limit as within it (200 is 1%)', () => {
    const days = base100()
    days[49] = tradeOf(50, -200)
    expect(status(card(days), 'worst_day')).toBe('met')
  })

  it('fails on a peak-to-trough fall over 5%: day 40 (-10) then twelve days of -90 is 1,090 (5.45%), each day under 1%', () => {
    const days = base100()
    for (let n = 41; n <= 52; n++) days[n - 1] = tradeOf(n, -90)
    const s = card(days)
    expect(s.drawdown.amount).toBe(1090)
    expect(s.drawdown.fraction).toBeCloseTo(0.0545, 6)
    expect(status(s, 'worst_day')).toBe('met')
    expect(status(s, 'drawdown')).toBe('failed')
    expect(s.verdict).toBe('fail')
  })

  it('fails when the index comparison is not beaten (index +50% a day is 5,000 against a net of 1,700)', () => {
    const days = Array.from({ length: 100 }, (_, i) => tradeOf(i + 1, baseGross(i + 1), 0.5))
    const s = card(days)
    expect(s.index.comparison).toBe(5000)
    expect(status(s, 'index')).toBe('failed')
    expect(s.verdict).toBe('fail')
  })

  it('leaves closed days out of every count and lists no-trade days separately', () => {
    const days = [
      ...base100(),
      makeClosedDay(dayN(101)),
      makeClosedDay(dayN(102)),
      { date: dayN(103), kind: 'no_trade' as const, reason: 'no_selection', settledAt: `${dayN(103)}T10:20:00Z` },
      { date: dayN(104), kind: 'no_trade' as const, reason: 'no_selection', settledAt: `${dayN(104)}T10:20:00Z` },
      {
        date: dayN(105),
        kind: 'no_trade' as const,
        reason: 'price_above_allocation',
        settledAt: `${dayN(105)}T10:20:00Z`,
      },
    ]
    const s = card(days)
    expect(s.tradesCompleted).toBe(100)
    expect(s.closedDays).toBe(2)
    expect(s.daysRecorded).toBe(103)
    expect(s.noTradeByReason).toEqual({ no_selection: 2, price_above_allocation: 1 })
    expect(s.net.amount).toBe(1700)
  })

  it('sets policyChanged when there is more than one policy entry, not otherwise', () => {
    expect(card().policyChanged).toBe(false)
    const changed = card(base100(), [zeroPolicy(), zeroPolicy({ effectiveFrom: dayN(60), reason: 'raised minimum' })])
    expect(changed.policyChanged).toBe(true)
  })

  it('judges each day against the capital in force that day (a 300 loss is 0.75% of 40,000)', () => {
    const days = base100()
    days[69] = tradeOf(70, -300)
    const s = card(days, [
      zeroPolicy(),
      zeroPolicy({ effectiveFrom: dayN(60), reason: 'more capital', capital: 40000 }),
    ])
    expect(s.worstDay?.fraction).toBeCloseTo(0.0075, 6)
    expect(status(s, 'worst_day')).toBe('met')
  })
})

describe('scorecard costs (FR-012)', () => {
  it('recomputes costs from the stored fills with the rate set the latest policy names, not the stored costs', () => {
    // The stored record claims 50 of costs; the zero-cost set says there are none, so net = gross.
    const day = tradeOf(1, 20)
    if (day.trade) {
      day.trade.costs.total = 50
      day.trade.net = -30
    }
    const s = card([day])
    expect(s.net.amount).toBe(20)
  })

  it('is labelled provisional under an unverified rate set and not under a verified one', () => {
    const provisional = buildScorecard({ days: [makeTradeDay('2026-12-02')], policy: [], rateSets: sets })
    expect(provisional.provisional).toBe(true)
    expect(card().provisional).toBe(false)
  })

  it('falls back to the stored costs, labelled provisional, when the named rate set is unknown', () => {
    const day = tradeOf(1, 20)
    if (day.trade) {
      day.trade.costs.total = 5
      day.trade.net = 15
    }
    const s = card([day], [zeroPolicy({ rateSetId: 'no-such-set' })])
    expect(s.net.amount).toBe(15)
    expect(s.provisional).toBe(true)
  })
})

describe('the evaluation clock (shadow run)', () => {
  it('counts every record while no policy entry exists, so the shadow run can be watched', () => {
    const s = buildScorecard({ days: base100().slice(0, 10), policy: [], rateSets: sets })
    expect(s.tradesCompleted).toBe(10)
    expect(s.shadowDaysExcluded).toBe(0)
  })

  it('leaves out records dated before the first policy entry once one exists', () => {
    // Policy starts on day 6, so days 1 to 5 are the shadow run: day 5 is not counted and day 6 is.
    const s = card(base100().slice(0, 10), [zeroPolicy({ effectiveFrom: dayN(6) })])
    expect(s.tradesCompleted).toBe(5)
    expect(s.shadowDaysExcluded).toBe(5)
    expect(s.net.amount).toBe(70) // days 6 to 9 gain 20 each (80) and day 10 loses 10
  })

  it('counts the start date itself', () => {
    const s = card(base100().slice(0, 3), [zeroPolicy({ effectiveFrom: dayN(3) })])
    expect(s.tradesCompleted).toBe(1)
  })
})
