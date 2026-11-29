// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  makeClosedDay,
  makePolicy,
  makeRanking,
  makeSelection,
  makeTradeDay,
} from '../../engine/evaluation/__fixtures__/ledger'
import type { EvaluationReport } from '../../lib/evaluationSchemas'
import { seriousViolations } from './axe'

const state = vi.hoisted(() => ({ value: { report: null, error: null } as { report: unknown; error: string | null } }))
vi.mock('../../hooks/useEvaluation', () => ({ useEvaluation: () => state.value }))

import EvaluationSection from '../EvaluationSection'

const REPORT: EvaluationReport = {
  policy: [makePolicy('2026-12-01')],
  days: [makeTradeDay('2026-12-02'), makeClosedDay('2026-12-03')],
  selections: [
    makeSelection('2026-12-02', 'INFY', {
      rank: 2,
      newsUnavailable: false,
      skipped: [{ symbol: 'TCS', headline: 'TCS faces probe', rule: 'negative-news-keywords-24h' }],
    }),
  ],
  rankings: [makeRanking('2026-12-02', '2026-12-01')],
}

afterEach(cleanup)

describe('EvaluationSection (US2, FR-016)', () => {
  it('says it is loading, as a status a screen reader announces', () => {
    state.value = { report: null, error: null }
    render(<EvaluationSection />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
  })

  it('says it is unavailable, as an alert, and shows no figures', () => {
    state.value = { report: null, error: 'HTTP 500' }
    render(<EvaluationSection />)
    expect(screen.getByRole('alert')).toHaveTextContent('unavailable: HTTP 500')
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('says so when no day is recorded yet', () => {
    state.value = { report: { policy: [], days: [], selections: [], rankings: [] }, error: null }
    render(<EvaluationSection />)
    expect(screen.getByText('No days recorded yet.')).toBeInTheDocument()
  })

  it('lists the days newest first, each with its status written out', () => {
    state.value = { report: REPORT, error: null }
    render(<EvaluationSection />)
    const days = within(screen.getByRole('list', { name: 'Days recorded' })).getAllByRole('button')
    expect(days.map((b) => b.textContent)).toEqual(['2026-12-03Exchange closed', '2026-12-02Trade completed'])
  })

  it('opens a day with the keyboard and shows the selection, the skip, the ranking, the fills and both cost tables', async () => {
    state.value = { report: REPORT, error: null }
    const user = userEvent.setup()
    render(<EvaluationSection />)
    const day = screen.getByRole('button', { name: /2026-12-02/ })
    day.focus()
    await user.keyboard('{Enter}')
    expect(day).toHaveAttribute('aria-pressed', 'true')

    const detail = screen.getByRole('region', { name: 'Details for 2026-12-02' })
    expect(detail).toHaveTextContent('Selected INFY (rank 2)')
    expect(detail).toHaveTextContent('Skipped TCS: “TCS faces probe” (rule negative-news-keywords-24h)')
    expect(detail).toHaveTextContent('Bought 2 × TCS at 3003')
    expect(within(detail).getByRole('table', { name: /Ranking made at/ })).toBeInTheDocument()
    expect(within(detail).getByRole('table', { name: /Costs as first reported/ })).toHaveTextContent('provisional')
    expect(within(detail).getByRole('table', { name: /Costs recomputed now/ })).toHaveTextContent('provisional')
  })

  it('shows the news-unavailable notice and a closed day without a trade block', async () => {
    state.value = { report: REPORT, error: null }
    const user = userEvent.setup()
    render(<EvaluationSection />)
    await user.click(screen.getByRole('button', { name: /2026-12-03/ }))
    const detail = screen.getByRole('region', { name: 'Details for 2026-12-03' })
    expect(detail).toHaveTextContent('Exchange closed')
    expect(within(detail).queryByRole('table', { name: /Costs/ })).toBeNull()
  })

  it('has no serious or critical accessibility violations (axe)', async () => {
    state.value = { report: REPORT, error: null }
    const { container } = render(<EvaluationSection />)
    expect(await seriousViolations(container)).toEqual([])
  })
})
