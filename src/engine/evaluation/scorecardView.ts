// Words, icons and notices for the scorecard (NFR-004). Pure. Every status is a word and an icon name,
// never only a colour, so it reads the same without colour vision.

import type { CriterionId, CriterionStatus, Scorecard, Verdict } from './scorecard'

export type IconName = 'check' | 'clock' | 'cross'

export interface StatusView {
  label: string
  icon: IconName
}

export const STATUS_VIEW: Record<CriterionStatus, StatusView> = {
  met: { label: 'Met', icon: 'check' },
  not_yet: { label: 'Not yet', icon: 'clock' },
  failed: { label: 'Failed', icon: 'cross' },
}

export const VERDICT_VIEW: Record<Verdict, StatusView> = {
  pass: { label: 'Pass', icon: 'check' },
  not_yet: { label: 'Not yet decided', icon: 'clock' },
  fail: { label: 'Fail', icon: 'cross' },
}

const CRITERION_LABEL: Record<CriterionId, string> = {
  trades: 'Enough completed trades',
  net: 'Net result is positive',
  worst_day: 'Worst day within the limit',
  drawdown: 'Peak-to-trough within the limit',
  index: 'Beats the Nifty 50 over the same hours',
}

const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const percent = (f: number) => `${(f * 100).toFixed(2)}%`

export interface CriterionView extends StatusView {
  id: CriterionId
  name: string
  detail: string
}

export interface ScorecardView {
  verdict: StatusView
  summary: string
  criteria: CriterionView[]
  notices: string[]
}

function detailFor(id: CriterionId, s: Scorecard): string {
  switch (id) {
    case 'trades':
      return s.remainingTrades > 0
        ? `${s.tradesCompleted} of ${s.minTrades} completed; ${s.remainingTrades} to go`
        : `${s.tradesCompleted} completed (needed ${s.minTrades})`
    case 'net':
      return `${rupees(s.net.amount)} (${percent(s.net.fraction)} of capital)`
    case 'worst_day':
      return s.worstDay
        ? `${s.worstDay.date}: ${rupees(s.worstDay.amount)} (${percent(s.worstDay.fraction)} of capital)`
        : 'no losing day yet'
    case 'drawdown':
      return `${rupees(s.drawdown.amount)} (${percent(s.drawdown.fraction)} of capital)`
    case 'index':
      return `the index would have made ${rupees(s.index.comparison)} on the same money`
  }
}

export function buildScorecardView(s: Scorecard): ScorecardView {
  const notices: string[] = []
  if (s.provisional) {
    notices.push(
      'Provisional: costs use placeholder rates, not the tariff on your own broker account. Treat the result as an estimate.',
    )
  }
  if (s.policyChanged) {
    notices.push('The pass mark was changed during the evaluation. See the policy history for when and why.')
  }
  if (s.shadowDaysExcluded > 0) {
    notices.push(
      `${s.shadowDaysExcluded} earlier day${s.shadowDaysExcluded === 1 ? '' : 's'} from the shadow run before the start date ${s.shadowDaysExcluded === 1 ? 'is' : 'are'} not counted.`,
    )
  }
  const zeroDays = Object.entries(s.noTradeByReason)
  const noTrades = zeroDays.reduce((sum, [, n]) => sum + n, 0)
  return {
    verdict: VERDICT_VIEW[s.verdict],
    summary: `${s.tradesCompleted} completed trade${s.tradesCompleted === 1 ? '' : 's'} over ${s.daysRecorded} day${s.daysRecorded === 1 ? '' : 's'} (${noTrades} without a trade, ${s.closedDays} exchange-closed day${s.closedDays === 1 ? '' : 's'} not counted).`,
    criteria: s.criteria.map((c) => ({
      id: c.id,
      name: CRITERION_LABEL[c.id],
      detail: detailFor(c.id, s),
      ...STATUS_VIEW[c.status],
    })),
    notices,
  }
}
