import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logEvaluation } from './evaluationLog'

let lines: string[]
beforeEach(() => {
  lines = []
  vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line))
})
afterEach(() => vi.restoreAllMocks())

describe('logEvaluation', () => {
  it('writes one JSON line with the event and the allowed attributes', () => {
    logEvaluation('evaluation.selected', { date: '2026-12-02', rank: 1, newsUnavailable: true })
    expect(JSON.parse(lines[0])).toEqual({
      event: 'evaluation.selected',
      date: '2026-12-02',
      rank: 1,
      newsUnavailable: true,
    })
  })

  it('keeps short identifier-like strings (dates, reasons, outcomes)', () => {
    logEvaluation('evaluation.no_selection', { date: '2026-12-02', reason: 'all_candidates_skipped' })
    expect(JSON.parse(lines[0])).toMatchObject({ reason: 'all_candidates_skipped' })
  })

  it('redacts a headline-like or token-like string instead of logging it', () => {
    logEvaluation('evaluation.no_selection', { date: '2026-12-02', reason: 'TCS faces SEBI probe over disclosures' })
    logEvaluation('evaluation.no_selection', { date: '2026-12-02', reason: 'A'.repeat(80) })
    expect(JSON.parse(lines[0]).reason).toBe('[redacted]')
    expect(JSON.parse(lines[1]).reason).toBe('[redacted]')
    expect(lines.join('')).not.toContain('SEBI')
    expect(lines.join('')).not.toContain('AAAA')
  })

  it('drops attributes that are not on the allowed list, so a price list or token can never be added', () => {
    logEvaluation('evaluation.settled', {
      date: '2026-12-02',
      outcome: 'close',
      prices: '3000,3001',
      accessToken: 'SECRET-TOKEN',
    } as never)
    const logged = JSON.parse(lines[0])
    expect(logged).toEqual({ event: 'evaluation.settled', date: '2026-12-02', outcome: 'close' })
    expect(lines[0]).not.toContain('SECRET-TOKEN')
  })

  it('does not log objects or arrays', () => {
    logEvaluation('evaluation.ranked', { date: '2026-12-02', count: [1, 2, 3] as never })
    expect(JSON.parse(lines[0])).toEqual({ event: 'evaluation.ranked', date: '2026-12-02' })
  })
})
