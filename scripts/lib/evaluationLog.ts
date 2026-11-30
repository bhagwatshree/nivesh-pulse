// Structured log events for the evaluation jobs (spec 003, plan.md Observability Design).
//
// Labels are bounded on purpose: only the attribute names below can be logged, and a string is
// kept only if it looks like an identifier (a date, a reason, an outcome). Anything else, such as
// a headline, a price list or a token, is replaced by "[redacted]" or dropped, so it cannot reach
// a log by accident.

export type EvaluationEvent =
  | 'evaluation.ranked'
  | 'evaluation.selected'
  | 'evaluation.no_selection'
  | 'evaluation.news_unavailable'
  | 'evaluation.entry_recorded'
  | 'evaluation.exit_recorded'
  | 'evaluation.settled'
  | 'evaluation.closed_day'
  | 'evaluation.costs_recalculated'

const ALLOWED_ATTRIBUTES = new Set([
  'date',
  'count',
  'rank',
  'newsUnavailable',
  'reason',
  'outcome',
  'rateSetId',
  'days',
])
const IDENTIFIER = /^[A-Za-z0-9_.:-]{1,40}$/

export type EvaluationAttributes = Partial<Record<'date' | 'reason' | 'outcome' | 'rateSetId', string>> &
  Partial<Record<'count' | 'rank' | 'days', number>> &
  Partial<Record<'newsUnavailable', boolean>>

export function logEvaluation(event: EvaluationEvent, attributes: EvaluationAttributes = {}): void {
  const safe: Record<string, string | number | boolean> = { event }
  for (const [key, value] of Object.entries(attributes)) {
    if (!ALLOWED_ATTRIBUTES.has(key)) continue
    if (typeof value === 'number' || typeof value === 'boolean') safe[key] = value
    else if (typeof value === 'string') safe[key] = IDENTIFIER.test(value) ? value : '[redacted]'
  }
  console.log(JSON.stringify(safe))
}
