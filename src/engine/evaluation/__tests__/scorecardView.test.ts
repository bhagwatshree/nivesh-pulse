import { describe, expect, it } from 'vitest'
import { buildScorecard } from '../scorecard'
import { buildScorecardView, STATUS_VIEW, VERDICT_VIEW } from '../scorecardView'
import { RATE_SETS } from '../policy'
import { ZERO_SET, base100, tradeOf, zeroPolicy } from './fixtures/trades100'

const sets = [...RATE_SETS, ZERO_SET]
const view = (days = base100(), policy = [zeroPolicy()]) =>
  buildScorecardView(buildScorecard({ days, policy, rateSets: sets }))

describe('scorecard view (NFR-004)', () => {
  it('gives every status a word and an icon name, all different, so colour is never the only signal', () => {
    for (const table of [STATUS_VIEW, VERDICT_VIEW]) {
      const views = Object.values(table)
      expect(views.every((v) => v.label.length > 0 && v.icon.length > 0)).toBe(true)
      expect(new Set(views.map((v) => v.icon)).size).toBe(views.length)
      expect(new Set(views.map((v) => v.label)).size).toBe(views.length)
    }
  })

  it('shows each criterion with its name, a status word, an icon and its figure', () => {
    const v = view()
    expect(v.criteria).toHaveLength(5)
    for (const c of v.criteria)
      expect(c).toMatchObject({ name: expect.any(String), label: expect.any(String), icon: expect.any(String) })
    expect(v.verdict).toEqual({ label: 'Pass', icon: 'check' })
    expect(v.criteria.find((c) => c.id === 'net')?.detail).toContain('1,700.00')
  })

  it('says how many trades remain before 100', () => {
    const v = view(base100().slice(0, 40))
    expect(v.criteria[0]).toMatchObject({ label: 'Not yet', detail: '40 of 100 completed; 60 to go' })
    expect(v.verdict.label).toBe('Not yet decided')
  })

  it('shows a failure with a cross and the word Failed', () => {
    const v = view(Array.from({ length: 100 }, (_, i) => tradeOf(i + 1, -1)))
    expect(v.verdict).toEqual({ label: 'Fail', icon: 'cross' })
    expect(v.criteria.find((c) => c.id === 'net')).toMatchObject({ label: 'Failed', icon: 'cross' })
  })

  it('adds the provisional notice only when the rates are unverified', () => {
    expect(view().notices.some((n) => n.startsWith('Provisional'))).toBe(false)
    const provisional = buildScorecardView(buildScorecard({ days: base100(), policy: [] }))
    expect(provisional.notices.some((n) => n.startsWith('Provisional'))).toBe(true)
  })

  it('says how many shadow-run days are not counted, only when there are some', () => {
    expect(view().notices.join(' ')).not.toContain('shadow run')
    const v = view(base100().slice(0, 10), [zeroPolicy({ effectiveFrom: '2027-01-09' })])
    expect(v.notices.join(' ')).toContain('5 earlier days from the shadow run')
  })

  it('adds the policy-changed notice only when the pass mark was changed', () => {
    expect(view().notices.join(' ')).not.toContain('pass mark was changed')
    const changed = view(base100(), [zeroPolicy(), zeroPolicy({ effectiveFrom: '2027-03-01', reason: 'tune' })])
    expect(changed.notices.join(' ')).toContain('pass mark was changed')
  })
})
