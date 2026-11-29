import { describe, expect, it } from 'vitest'
import {
  DEFAULT_POLICY,
  PROVISIONAL_RATE_SET_ID,
  RATE_SETS,
  costRatesFor,
  fillPrice,
  getRateSet,
  isProvisional,
  policyInForce,
  type CostRateSet,
} from '../policy'
import { PolicyEntrySchema } from '../../../lib/evaluationSchemas'
import { makePolicy } from '../__fixtures__/ledger'
import { PAPER_COST_RATES } from '../../costs'

describe('default policy', () => {
  it('matches the values in data-model.md and passes the policy schema', () => {
    expect(DEFAULT_POLICY).toMatchObject({
      capital: 20000,
      positionFraction: 0.4,
      stopFraction: 0.02,
      slippageBps: 10,
      minTrades: 100,
      maxDayLossFraction: 0.01,
      maxDrawdownFraction: 0.05,
      rateSetId: PROVISIONAL_RATE_SET_ID,
    })
    expect(PolicyEntrySchema.safeParse(DEFAULT_POLICY).success).toBe(true)
  })
})

describe('policyInForce', () => {
  const first = makePolicy('2026-12-01')
  const second = makePolicy('2026-12-15', { capital: 30000, reason: 'raise capital' })

  it('returns the built-in defaults before any entry exists or before the first entry starts', () => {
    expect(policyInForce([], '2026-12-10')).toBe(DEFAULT_POLICY)
    expect(policyInForce([first], '2026-11-30')).toBe(DEFAULT_POLICY)
  })

  it('returns the latest entry whose effective date is not after the day', () => {
    expect(policyInForce([first, second], '2026-12-01')).toBe(first)
    expect(policyInForce([first, second], '2026-12-14')).toBe(first)
    expect(policyInForce([first, second], '2026-12-15')).toBe(second)
    expect(policyInForce([first, second], '2027-03-01')).toBe(second)
  })

  it('does not depend on the order the entries are supplied in', () => {
    expect(policyInForce([second, first], '2026-12-20')).toBe(second)
  })
})

describe('cost rate sets', () => {
  it('ships one provisional (unverified) set built on the existing paper rates', () => {
    const set = getRateSet(PROVISIONAL_RATE_SET_ID)
    expect(set).toMatchObject({ verified: false })
    expect(set?.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(RATE_SETS).toHaveLength(1)
  })

  it('reports a result as provisional while its rate set is unverified, or unknown', () => {
    expect(isProvisional(PROVISIONAL_RATE_SET_ID)).toBe(true)
    expect(isProvisional('no-such-set')).toBe(true)
    const verified: CostRateSet = { id: 'real-2026-12', asOf: '2026-12-20', verified: true, rates: PAPER_COST_RATES }
    expect(isProvisional('real-2026-12', [verified])).toBe(false)
  })

  it('uses the rate set the policy names and charges slippage through the fill prices, not again as a cost', () => {
    const rates = costRatesFor(makePolicy('2026-12-01'))
    expect(rates.slippageBps).toBe(0)
    expect(rates.brokerageCapPct).toBe(PAPER_COST_RATES.brokerageCapPct)
    expect(rates.sttSellPct).toBe(PAPER_COST_RATES.sttSellPct)
  })

  it('refuses an unknown rate set instead of silently using another', () => {
    expect(() => costRatesFor(makePolicy('2026-12-01', { rateSetId: 'no-such-set' }))).toThrow('no-such-set')
  })
})

describe('fillPrice', () => {
  it('worsens a buy upward and a sell downward by the allowance, to the paisa', () => {
    expect(fillPrice(3000, 'buy', 10)).toBe(3003)
    expect(fillPrice(3060, 'sell', 10)).toBe(3056.94)
  })

  it('leaves the price unchanged at zero slippage', () => {
    expect(fillPrice(1234.56, 'buy', 0)).toBe(1234.56)
    expect(fillPrice(1234.56, 'sell', 0)).toBe(1234.56)
  })
})
