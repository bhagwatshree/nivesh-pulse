import { useMemo } from 'react'
import type { EvaluationReport } from '../lib/evaluationSchemas'
import { buildScorecard } from '../engine/evaluation/scorecard'
import { buildScorecardView, type IconName } from '../engine/evaluation/scorecardView'

// The icon is decoration; the word beside it carries the meaning (accessibility: not colour alone).
const GLYPH: Record<IconName, string> = { check: '✓', clock: '…', cross: '✗' }

export default function EvaluationScorecard({ report }: { report: EvaluationReport }) {
  const view = useMemo(() => buildScorecardView(buildScorecard({ days: report.days, policy: report.policy })), [report])

  return (
    <div className="eval-scorecard" role="region" aria-labelledby="eval-scorecard-title">
      <h3 id="eval-scorecard-title" className="track-h">
        Scorecard against the pass mark:{' '}
        <span className="eval-verdict">
          <span aria-hidden="true">{GLYPH[view.verdict.icon]} </span>
          {view.verdict.label}
        </span>
      </h3>
      <p>{view.summary}</p>
      {view.notices.map((n) => (
        <p key={n} className="eval-notice" role="note">
          {n}
        </p>
      ))}
      <table className="eval-table">
        <caption className="sr-only">Pass-mark criteria</caption>
        <thead>
          <tr>
            <th scope="col">Criterion</th>
            <th scope="col">Status</th>
            <th scope="col">Figure</th>
          </tr>
        </thead>
        <tbody>
          {view.criteria.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.name}</th>
              <td>
                <span aria-hidden="true">{GLYPH[c.icon]} </span>
                {c.label}
              </td>
              <td>{c.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
