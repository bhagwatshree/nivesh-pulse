// The `eval:policy` mode (FR-011): append one dated policy entry with a reason.
// Entries are only ever added: this never edits or removes one, and a new entry must start later than
// the latest one. The proxy enforces the same rules; checking here gives a clear message first.
//
//   npm run eval:policy -- --from 2027-01-04 --reason "evaluation start"
//   npm run eval:policy -- --from 2027-03-01 --reason "recorded real rates" --rate-set verified-2027-03
//
// Any parameter not given is carried over from the entry in force, or the built-in defaults.

import { isValidDate } from '../../src/engine/evaluation/calendar'
import { RATE_SETS, getRateSet, policyInForce } from '../../src/engine/evaluation/policy'
import { PolicyEntrySchema, type LedgerResponse, type PolicyEntry } from '../../src/lib/evaluationSchemas'

import type { EvaluationAttributes, EvaluationEvent } from './evaluationLog'

export interface PolicyRunDeps {
  loadLedger: () => Promise<LedgerResponse>
  save: (entry: PolicyEntry) => Promise<void>
  log: (line: string) => void
  dryRun: boolean
  emit?: (event: EvaluationEvent, attributes?: EvaluationAttributes) => void
}

const NUMERIC_FLAGS: Record<string, keyof PolicyEntry> = {
  '--capital': 'capital',
  '--position-fraction': 'positionFraction',
  '--stop-fraction': 'stopFraction',
  '--slippage-bps': 'slippageBps',
  '--min-trades': 'minTrades',
  '--max-day-loss': 'maxDayLossFraction',
  '--max-drawdown': 'maxDrawdownFraction',
}

function flag(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

/** 0 = stored (or shown, in a dry run), 2 = the request was not valid, so nothing was stored. */
export async function runPolicyMode(args: readonly string[], deps: PolicyRunDeps): Promise<number> {
  const from = flag(args, '--from')
  const reason = flag(args, '--reason')?.trim()
  if (!from || !isValidDate(from)) {
    deps.log('--from YYYY-MM-DD is required: the first day the entry applies.')
    return 2
  }
  if (!reason) {
    deps.log('--reason "<why>" is required: every policy entry records why it was set.')
    return 2
  }

  const ledger = await deps.loadLedger()
  const existing = ledger.policy.map((p) => p.record as PolicyEntry)
  const latest = existing.reduce<string | undefined>(
    (best, p) => (best === undefined || p.effectiveFrom > best ? p.effectiveFrom : best),
    undefined,
  )
  if (latest !== undefined && from <= latest) {
    deps.log(`--from must be later than the latest entry (${latest}); entries are never edited, only added.`)
    return 2
  }

  const entry: Record<string, unknown> = { ...policyInForce(existing, from), effectiveFrom: from, reason }
  for (const [name, field] of Object.entries(NUMERIC_FLAGS)) {
    const raw = flag(args, name)
    if (raw !== undefined) entry[field] = Number(raw)
  }
  const rateSet = flag(args, '--rate-set')
  if (rateSet !== undefined) entry.rateSetId = rateSet

  const parsed = PolicyEntrySchema.safeParse(entry)
  if (!parsed.success) {
    deps.log(`The policy entry is not valid: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`)
    return 2
  }
  if (!getRateSet(parsed.data.rateSetId, RATE_SETS)) {
    deps.log(`Unknown rate set "${parsed.data.rateSetId}". Known: ${RATE_SETS.map((s) => s.id).join(', ')}.`)
    return 2
  }

  if (deps.dryRun) {
    deps.log(`Dry run, nothing stored. Would add: ${JSON.stringify(parsed.data)}`)
    return 0
  }
  await deps.save(parsed.data)
  // A different rate set means every earlier day is now recomputed (FR-012): make that visible in the logs.
  if (parsed.data.rateSetId !== policyInForce(existing, from).rateSetId) {
    deps.emit?.('evaluation.costs_recalculated', { rateSetId: parsed.data.rateSetId })
  }
  deps.log(`Policy entry stored, effective from ${from}.`)
  return 0
}
