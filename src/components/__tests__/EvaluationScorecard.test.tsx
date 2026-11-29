// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { makePolicy, makeTradeDay } from '../../engine/evaluation/__fixtures__/ledger'
import type { EvaluationReport } from '../../lib/evaluationSchemas'
import { seriousViolations } from './axe'
import EvaluationScorecard from '../EvaluationScorecard'

const report = (over: Partial<EvaluationReport> = {}): EvaluationReport => ({
  policy: [makePolicy('2026-12-01')],
  days: [makeTradeDay('2026-12-02')],
  selections: [],
  rankings: [],
  ...over,
})

afterEach(cleanup)

describe('EvaluationScorecard (US3, NFR-004)', () => {
  it('shows the verdict and every criterion as words, with the trades still to go', () => {
    render(<EvaluationScorecard report={report()} />)
    expect(screen.getByRole('heading', { name: /Scorecard against the pass mark/ })).toHaveTextContent(
      'Not yet decided',
    )
    const table = screen.getByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(5)
    expect(within(rows[0]).getByRole('rowheader')).toHaveTextContent('Enough completed trades')
    expect(rows[0]).toHaveTextContent('Not yet')
    expect(rows[0]).toHaveTextContent('1 of 100 completed; 99 to go')
  })

  it('marks the icon decorative, so the word carries the meaning', () => {
    const { container } = render(<EvaluationScorecard report={report()} />)
    const icons = container.querySelectorAll('[aria-hidden="true"]')
    expect(icons.length).toBeGreaterThan(0)
    for (const icon of icons) expect(icon.textContent).toMatch(/^[✓…✗] ?$/)
  })

  it('shows the provisional notice while the rates are unverified', () => {
    render(<EvaluationScorecard report={report()} />)
    expect(screen.getByRole('note')).toHaveTextContent(/^Provisional/)
  })

  it('shows the pass-mark-changed notice when there is more than one policy entry', () => {
    render(
      <EvaluationScorecard
        report={report({ policy: [makePolicy('2026-12-01'), makePolicy('2027-02-01', { reason: 'tune' })] })}
      />,
    )
    expect(screen.getAllByRole('note').map((n) => n.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('pass mark was changed')]),
    )
  })

  it('has no serious or critical accessibility violations (axe)', async () => {
    const { container } = render(<EvaluationScorecard report={report()} />)
    expect(await seriousViolations(container)).toEqual([])
  })
})
