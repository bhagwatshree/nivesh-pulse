import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makePolicy, makeSelection, makeTradeDay } from '../../src/engine/evaluation/__fixtures__/ledger'
import type { LedgerResponse } from '../../src/lib/evaluationSchemas'
import { createDryRunIo } from './evaluationDryRun'
import { logEvaluation } from './evaluationLog'
import { jobFailedMessage, noSelectionMessage, sendNotice } from './evaluationNotice'
import { buildEvaluationSection } from './evaluationReport'
import { runNotice, runRank, runSelect, runSettle, type RunDeps, type RunIo } from './evaluationRun'

// NFR-003: no token, secret or headline text reaches a log line or an email. The headline is stored in
// the selection on purpose (FR-016, so a skip can be traced); it must not leave through any other channel.

const TOKEN = 'TOKEN-CANARY-abc123'
const SECRET = 'SECRET-CANARY-xyz789'
const HEADLINE = 'TCS faces SEBI probe over disclosures' // the skip headline in the synthetic news fixture
const DATE = '2026-12-02'

let output: string[]

beforeEach(() => {
  output = []
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void output.push(a.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void output.push(a.join(' ')))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function deps(mode: 'rank' | 'select' | 'settle' | 'notice', io?: Partial<RunIo>): RunDeps {
  const base = createDryRunIo({ mode, date: DATE })
  const saved: unknown[] = []
  return {
    io: {
      ...base,
      fetchToken: async () => TOKEN,
      save: async (_k, _d, record) => void saved.push(record),
      sendNotice: async (m) => void output.push(`${m.subject} ${m.html}`),
      ...io,
    },
    nowMs: Date.parse(
      `${mode === 'rank' ? '2026-12-01' : DATE}T${mode === 'rank' ? '16:10' : mode === 'select' || mode === 'notice' ? '08:20' : '15:47'}:00+05:30`,
    ),
    dryRun: false,
    print: (line) => output.push(line),
    emit: logEvaluation,
  }
}

const everything = () => output.join('\n')

describe('what the evaluation jobs print and log (NFR-003)', () => {
  it('never prints the token, the secret or a headline while ranking, selecting and settling', async () => {
    await runRank(deps('rank'), '2026-12-01')
    await runSelect(deps('select'), DATE)
    await runSettle(deps('settle'), DATE)
    const text = everything()
    expect(text.length).toBeGreaterThan(0)
    for (const secret of [TOKEN, SECRET, HEADLINE, 'SEBI probe', 'example.test']) expect(text).not.toContain(secret)
  })

  it('keeps a headline out of the log even when the selection skipped on it', async () => {
    const saved: unknown[] = []
    await runSelect(deps('select', { save: async (_k, _d, r) => void saved.push(r) }), DATE)
    // The skip is stored (traceability), and only there.
    expect(JSON.stringify(saved)).toContain('SEBI probe')
    expect(everything()).not.toContain('SEBI probe')
  })

  it('redacts a headline or a token passed to the logger by mistake', () => {
    logEvaluation('evaluation.no_selection', { reason: HEADLINE, outcome: `Bearer ${TOKEN}` })
    expect(everything()).not.toContain('SEBI')
    expect(everything()).not.toContain(TOKEN)
  })
})

describe('what the emails carry (NFR-003)', () => {
  it('has no token, secret or headline in either notice, and does not send the key in the body', async () => {
    const fn = vi.fn(async () => Response.json({ id: 'x' }))
    vi.stubGlobal('fetch', fn)
    for (const message of [noSelectionMessage(DATE, 'all_candidates_skipped'), jobFailedMessage(DATE)]) {
      await sendNotice(message, { RESEND_API_KEY: SECRET, REPORT_TO: 'owner@example.test' })
    }
    for (const call of fn.mock.calls) {
      const init = (call as unknown as [string, RequestInit])[1]
      expect(String(init.body)).not.toContain(SECRET)
      expect(String(init.body)).not.toContain(TOKEN)
      expect(String(init.body)).not.toContain('SEBI')
    }
  })

  it('keeps the headline out of the daily-report section even when the ledger holds a skip', () => {
    const ledger: LedgerResponse = {
      policy: [{ record: makePolicy('2026-12-01'), sha256: 'h' }],
      records: [
        {
          kind: 'selection',
          date: DATE,
          sha256: 'h',
          record: makeSelection(DATE, 'INFY', { skipped: [{ symbol: 'TCS', headline: HEADLINE, rule: 'r' }] }),
        },
        { kind: 'trade', date: DATE, sha256: 'h', record: makeTradeDay(DATE) },
      ],
    }
    const html = buildEvaluationSection({ ledger, date: DATE })
    expect(html).not.toContain('SEBI')
    expect(html).not.toContain(TOKEN)
  })

  it('does not leak the provider key when the email provider refuses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(`denied ${SECRET}`, { status: 401 })),
    )
    const error = await runNotice(
      deps('notice', {
        sendNotice: (m) => sendNotice(m, { RESEND_API_KEY: SECRET, REPORT_TO: 'owner@example.test' }),
      }),
      DATE,
    ).catch((e: unknown) => e as Error)
    expect(String((error as Error).message ?? '')).not.toContain(SECRET)
  })
})
