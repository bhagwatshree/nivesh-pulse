import { afterEach, describe, expect, it, vi } from 'vitest'
import { RecordExistsError, loadLedger, savePolicyEntry, saveRecord } from './evaluationStore'
import { runAuditMode } from './evaluationAuditRun'
import { hashRecord } from '../../src/lib/hash'
import { makeClosedDay, makePolicy } from '../../src/engine/evaluation/__fixtures__/ledger'

const SECRET = 'secret-for-tests'

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => handler(String(input), init))
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('loadLedger', () => {
  it('sends the secret and parses a valid ledger', async () => {
    const fn = stubFetch(() => Response.json({ policy: [], records: [] }))
    expect(await loadLedger(SECRET)).toEqual({ policy: [], records: [] })
    expect((fn.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRET}`)
  })

  it('fails visibly on a non-OK response and on a wrong shape (never treated as empty)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubFetch(() => new Response('nope', { status: 500 }))
    await expect(loadLedger(SECRET)).rejects.toThrow('HTTP 500')
    stubFetch(() => Response.json({ records: 'not a list' }))
    await expect(loadLedger(SECRET)).rejects.toThrow('proxy.evaluation.ledger')
  })
})

describe('saveRecord and savePolicyEntry', () => {
  it('posts the record to its kind and date and returns the stored hash', async () => {
    const fn = stubFetch(() => Response.json({ status: 'ok', sha256: 'abc123' }))
    expect(await saveRecord('trade', '2026-12-01', makeClosedDay('2026-12-01'), SECRET)).toBe('abc123')
    expect(String(fn.mock.calls[0][0])).toContain('/internal/evaluation/trade/2026-12-01')
    expect(fn.mock.calls[0][1]?.method).toBe('POST')
  })

  it('reports a refused rewrite as RecordExistsError', async () => {
    stubFetch(() => Response.json({ error: 'already_exists' }, { status: 409 }))
    await expect(saveRecord('trade', '2026-12-01', makeClosedDay('2026-12-01'), SECRET)).rejects.toBeInstanceOf(
      RecordExistsError,
    )
  })

  it('fails on any other error status', async () => {
    stubFetch(() => new Response('bad', { status: 400 }))
    await expect(savePolicyEntry(makePolicy('2026-12-01'), SECRET)).rejects.toThrow('HTTP 400')
  })
})

describe('runAuditMode', () => {
  const policy = makePolicy('2026-12-01')

  it('returns 0 and prints the summary for a ledger with no errors', async () => {
    const lines: string[] = []
    const day = makeClosedDay('2026-12-01')
    const code = await runAuditMode({
      loadLedger: async () => ({
        policy: [{ record: policy, sha256: await hashRecord(policy) }],
        records: [{ kind: 'trade', date: '2026-12-01', record: day, sha256: await hashRecord(day) }],
      }),
      nowMs: Date.parse('2026-12-01T12:00:00Z'),
      log: (l) => lines.push(l),
    })
    expect(code).toBe(0)
    expect(lines.join('\n')).toContain('1 of 1 due trading days')
  })

  it('returns 1 when a trading day has no record', async () => {
    const lines: string[] = []
    const code = await runAuditMode({
      loadLedger: async () => ({ policy: [{ record: policy, sha256: await hashRecord(policy) }], records: [] }),
      nowMs: Date.parse('2026-12-01T12:00:00Z'),
      log: (l) => lines.push(l),
    })
    expect(code).toBe(1)
    expect(lines.join('\n')).toContain('missing_day')
  })

  it('returns 1 when a stored record was changed after it was hashed', async () => {
    const day = makeClosedDay('2026-12-01')
    const code = await runAuditMode({
      loadLedger: async () => ({
        policy: [{ record: policy, sha256: await hashRecord(policy) }],
        records: [
          { kind: 'trade', date: '2026-12-01', record: { ...day, reason: 'edited' }, sha256: await hashRecord(day) },
        ],
      }),
      nowMs: Date.parse('2026-12-01T12:00:00Z'),
      log: () => {},
    })
    expect(code).toBe(1)
  })
})
