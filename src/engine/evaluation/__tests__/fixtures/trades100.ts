// Prepared scorecard fixture with figures that can be checked by hand. Synthetic; no real prices.
//
// Every trade is 1 share bought at 100 and sold at 100 + gross, under a zero-cost rate set, so
// net = gross and nothing depends on the cost rates. Capital is 20,000 (policy default). The index
// opens at 25,000 and closes `indexPct` higher.
//
// BASE_100 (100 trade days):
//   days 10, 20, ... 100 lose 10; the other 90 days gain 20
//   net            = 90 x 20 - 10 x 10         = 1,700   (8.5% of capital)
//   worst day      = -10                       = 0.05% of capital   (limit 1%)
//   drawdown       = 10 (a 10 loss after a new high, recovered the next day) = 0.05% (limit 5%)
//   index compare  = 100 days x 0.1% x 100     = 10      (1 share x 100 entry = 100 per day)
//   verdict        = pass (1,700 > 10)

import type { DayRecord, PolicyEntry } from '../../../../lib/evaluationSchemas'
import { addDays } from '../../calendar'
import { makePolicy } from '../../__fixtures__/ledger'
import type { CostRateSet } from '../../policy'

export const ZERO_SET: CostRateSet = {
  id: 'zero',
  asOf: '2027-01-01',
  verified: true,
  rates: {
    brokeragePerOrder: 0,
    sttSellPct: 0,
    exchangeTxnPct: 0,
    sebiFeesPct: 0,
    gstPct: 0,
    stampDutyBuyPct: 0,
    slippageBps: 0,
  },
}

export const START = '2027-01-04'
export const dayN = (n: number) => addDays(START, n - 1)

export const zeroPolicy = (overrides: Partial<PolicyEntry> = {}): PolicyEntry =>
  makePolicy(START, { rateSetId: 'zero', ...overrides })

export function tradeOf(n: number, gross: number, indexPct = 0.001): DayRecord {
  return {
    date: dayN(n),
    kind: 'trade',
    trade: {
      symbol: 'TCS',
      quantity: 1,
      entryBar: '09:15',
      exitBar: '15:25',
      entryPriceRaw: 100,
      entryPrice: 100,
      exitPriceRaw: 100 + gross,
      exitPrice: 100 + gross,
      stopPrice: 98,
      endedBy: 'close',
      rateSetId: 'zero',
      slippageBps: 0,
      costs: { brokerage: 0, stt: 0, exchangeTxn: 0, sebiFees: 0, gst: 0, stampDuty: 0, slippage: 0, total: 0 },
      gross,
      net: gross,
    },
    index: { open: 25000, close: 25000 * (1 + indexPct), openBar: '09:15', closeBar: '15:25' },
    settledAt: `${dayN(n)}T10:20:00Z`,
  }
}

/** Day n of the base fixture: -10 every tenth day, otherwise +20. */
export const baseGross = (n: number) => (n % 10 === 0 ? -10 : 20)

export function base100(): DayRecord[] {
  return Array.from({ length: 100 }, (_, i) => tradeOf(i + 1, baseGross(i + 1)))
}
