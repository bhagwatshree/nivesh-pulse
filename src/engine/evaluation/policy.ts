// Evaluation policy and cost rate sets (spec 003, data-model.md: Policy, Cost rate set).
//
// Pure. The parameters live here as data, not as logic, so changing one is a recorded
// policy entry and never a code change (tasks.md notes).

import type { PolicyEntry } from '../../lib/evaluationSchemas'
import { PAPER_COST_RATES, type CostRates } from '../costs'

/** A named set of cost rates. `verified` stays false until the owner records the rates they really pay. */
export interface CostRateSet {
  id: string
  asOf: string
  verified: boolean
  rates: CostRates
}

export const PROVISIONAL_RATE_SET_ID = 'provisional-2026-11'

/**
 * The only set shipped so far: the paper trader's existing rates (Rs20-or-0.1% brokerage per leg, STT,
 * exchange charges, GST, stamp duty). It is not a verified tariff for the owner's account, so every
 * result computed with it is labelled provisional (FR-012).
 */
export const RATE_SETS: readonly CostRateSet[] = [
  { id: PROVISIONAL_RATE_SET_ID, asOf: '2026-11-29', verified: false, rates: PAPER_COST_RATES },
]

/** In force until a policy entry is stored (the shadow-run period, and any day before the first entry). */
export const DEFAULT_POLICY: PolicyEntry = {
  effectiveFrom: '2000-01-01',
  reason: 'built-in defaults (no policy entry has been stored yet)',
  capital: 20000,
  positionFraction: 0.4,
  stopFraction: 0.02,
  slippageBps: 10,
  minTrades: 100,
  maxDayLossFraction: 0.01,
  maxDrawdownFraction: 0.05,
  rateSetId: PROVISIONAL_RATE_SET_ID,
}

/** The entry with the latest `effectiveFrom` not after `date`; the defaults if there is none. */
export function policyInForce(entries: readonly PolicyEntry[], date: string): PolicyEntry {
  let best: PolicyEntry | undefined
  for (const entry of entries) {
    if (entry.effectiveFrom <= date && (best === undefined || entry.effectiveFrom > best.effectiveFrom)) best = entry
  }
  return best ?? DEFAULT_POLICY
}

export function getRateSet(id: string, sets: readonly CostRateSet[] = RATE_SETS): CostRateSet | undefined {
  return sets.find((s) => s.id === id)
}

/** True while the named set is unverified. An unknown id also counts as provisional. */
export function isProvisional(rateSetId: string, sets: readonly CostRateSet[] = RATE_SETS): boolean {
  const set = getRateSet(rateSetId, sets)
  return set === undefined || !set.verified
}

/**
 * Cost rates for a policy entry. Slippage is applied to the fill prices (FR-003, FR-004), so it is
 * set to zero here: charging it again as a cost would count it twice. Throws on an unknown set rather
 * than quietly using different rates.
 */
export function costRatesFor(policy: PolicyEntry, sets: readonly CostRateSet[] = RATE_SETS): CostRates {
  const set = getRateSet(policy.rateSetId, sets)
  if (!set) throw new Error(`Unknown cost rate set "${policy.rateSetId}"`)
  return { ...set.rates, slippageBps: 0 }
}

/** A raw bar price worsened by the slippage allowance: a buy fills higher, a sell fills lower. Rounded to the paisa. */
export function fillPrice(raw: number, side: 'buy' | 'sell', slippageBps: number): number {
  const factor = side === 'buy' ? 1 + slippageBps / 10_000 : 1 - slippageBps / 10_000
  return Math.round(raw * factor * 100) / 100
}
