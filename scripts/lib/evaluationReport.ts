// The evaluation section of the end-of-day email (spec 003, FR-013, FR-015).
// Built from the stored ledger and the scorecard. A failure to load the ledger gives one fallback line and
// never stops the report: the existing report is the one the owner already relies on.

import { buildScorecard } from '../../src/engine/evaluation/scorecard'
import { VERDICT_VIEW } from '../../src/engine/evaluation/scorecardView'
import {
  DayRecordSchema,
  PolicyEntrySchema,
  type DayRecord,
  type LedgerResponse,
  type PolicyEntry,
} from '../../src/lib/evaluationSchemas'
import type { CostRateSet } from '../../src/engine/evaluation/policy'
import type { EvaluationEvent, EvaluationAttributes } from './evaluationLog'

export const FALLBACK_LINE =
  'The six-month evaluation could not be loaded today; the section is skipped and the rest of this report is unaffected.'

const NO_TRADE_WORDS: Record<string, string> = {
  price_above_allocation: 'one share cost more than the allocation',
  data_unavailable: 'price data was not available',
  no_selection: 'no stock was selected',
  unfillable_close: 'the closing price could not be fixed',
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const inr = (n: number) =>
  `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function wrap(inner: string): string {
  return `<h3>Six-month evaluation (one stock a day)</h3>${inner}`
}

function todayLine(day: DayRecord | undefined): string {
  if (!day) return 'No evaluation record for today yet.'
  if (day.kind === 'closed') return 'The exchange was closed today; nothing was expected.'
  if (day.kind === 'no_trade') {
    const reason = day.reason ?? 'unknown'
    return `No trade today: ${escape(NO_TRADE_WORDS[reason] ?? reason)}.`
  }
  const t = day.trade
  if (!t) return 'No trade today.'
  return `${escape(t.symbol)}: bought ${t.quantity} at ${t.entryPrice.toFixed(2)}, sold at ${t.exitPrice.toFixed(2)} (${
    t.endedBy === 'stop' ? 'stop hit' : 'at the close'
  }); net ${inr(t.net)} after costs.`
}

export interface EvaluationSectionInput {
  ledger: LedgerResponse
  date: string
  rateSets?: readonly CostRateSet[]
  emit?: (event: EvaluationEvent, attributes?: EvaluationAttributes) => void
}

export function buildEvaluationSection(input: EvaluationSectionInput): string {
  const days = input.ledger.records
    .filter((r) => r.kind === 'trade')
    .map((r) => DayRecordSchema.safeParse(r.record))
    .flatMap((p) => (p.success ? [p.data] : []))
  const policy: PolicyEntry[] = input.ledger.policy
    .map((p) => PolicyEntrySchema.safeParse(p.record))
    .flatMap((p) => (p.success ? [p.data] : []))

  const card = buildScorecard({ days, policy, ...(input.rateSets ? { rateSets: input.rateSets } : {}) })

  // Trades settled under another rate set than the one now named are shown recalculated (FR-012).
  const latest = policy.reduce<PolicyEntry | undefined>(
    (best, p) => (best === undefined || p.effectiveFrom > best.effectiveFrom ? p : best),
    undefined,
  )
  const recalculated = latest ? days.filter((d) => d.trade && d.trade.rateSetId !== latest.rateSetId).length : 0
  if (recalculated > 0)
    input.emit?.('evaluation.costs_recalculated', { days: recalculated, rateSetId: latest?.rateSetId })

  const verdict = VERDICT_VIEW[card.verdict].label
  const lines = [
    `<p>${todayLine(days.find((d) => d.date === input.date))}</p>`,
    `<p>Running net result: <b>${inr(card.net.amount)}</b> (${(card.net.fraction * 100).toFixed(2)}% of capital). Completed trades: <b>${card.tradesCompleted} of ${card.minTrades}</b>. Days recorded: ${card.daysRecorded}. Standing: <b>${escape(verdict)}</b>.</p>`,
  ]
  if (card.provisional) {
    lines.push(
      '<p style="color:#8a5a00">Provisional: costs use placeholder rates, not your broker account&#39;s tariff.</p>',
    )
  }
  if (card.policyChanged) lines.push('<p>The pass mark was changed during the evaluation.</p>')
  return wrap(lines.join(''))
}

/** The section, or the fallback line if the ledger cannot be loaded. Never throws. */
export async function evaluationSectionOrFallback(
  loadLedger: () => Promise<LedgerResponse>,
  date: string,
  emit?: EvaluationSectionInput['emit'],
): Promise<string> {
  try {
    return buildEvaluationSection({ ledger: await loadLedger(), date, ...(emit ? { emit } : {}) })
  } catch {
    return wrap(`<p>${FALLBACK_LINE}</p>`)
  }
}
