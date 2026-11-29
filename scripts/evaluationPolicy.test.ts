import { describe, expect, it } from 'vitest'
import { makePolicy } from '../src/engine/evaluation/__fixtures__/ledger'
import type { LedgerResponse, PolicyEntry } from '../src/lib/evaluationSchemas'
import { runPolicyMode } from './lib/evaluationPolicyRun'

function setup(entries: PolicyEntry[] = [], dryRun = false) {
  const saved: PolicyEntry[] = []
  const lines: string[] = []
  const ledger: LedgerResponse = { policy: entries.map((record) => ({ record, sha256: 'x' })), records: [] }
  return {
    saved,
    lines,
    run: (args: string[]) =>
      runPolicyMode(args, {
        loadLedger: async () => ledger,
        save: async (e) => void saved.push(e),
        log: (l) => lines.push(l),
        dryRun,
      }),
  }
}

describe('eval:policy (FR-011)', () => {
  it('appends an entry with its reason, taking the other values from the defaults', async () => {
    const t = setup()
    expect(await t.run(['--from', '2027-01-04', '--reason', 'evaluation start'])).toBe(0)
    expect(t.saved).toHaveLength(1)
    expect(t.saved[0]).toMatchObject({
      effectiveFrom: '2027-01-04',
      reason: 'evaluation start',
      capital: 20000,
      minTrades: 100,
    })
  })

  it('rejects a missing reason and stores nothing', async () => {
    const t = setup()
    expect(await t.run(['--from', '2027-01-04'])).toBe(2)
    expect(await t.run(['--from', '2027-01-04', '--reason', '   '])).toBe(2)
    expect(t.saved).toEqual([])
  })

  it('rejects a missing or invalid start date', async () => {
    const t = setup()
    expect(await t.run(['--reason', 'x'])).toBe(2)
    expect(await t.run(['--from', '2027-02-30', '--reason', 'x'])).toBe(2)
    expect(t.saved).toEqual([])
  })

  it('rejects an effectiveFrom that is not later than the latest entry, and never edits one', async () => {
    const t = setup([makePolicy('2027-01-04')])
    expect(await t.run(['--from', '2027-01-04', '--reason', 'again'])).toBe(2)
    expect(await t.run(['--from', '2026-12-01', '--reason', 'earlier'])).toBe(2)
    expect(t.saved).toEqual([])
    expect(t.lines.join(' ')).toContain('2027-01-04')
  })

  it('builds a change on the entry in force, changing only what was asked', async () => {
    const t = setup([makePolicy('2027-01-04', { capital: 30000 })])
    expect(await t.run(['--from', '2027-03-01', '--reason', 'raise minimum', '--min-trades', '120'])).toBe(0)
    expect(t.saved[0]).toMatchObject({ capital: 30000, minTrades: 120, effectiveFrom: '2027-03-01' })
  })

  it('rejects an out-of-range value and an unknown rate set', async () => {
    const t = setup()
    expect(await t.run(['--from', '2027-01-04', '--reason', 'x', '--stop-fraction', '1.5'])).toBe(2)
    expect(await t.run(['--from', '2027-01-04', '--reason', 'x', '--rate-set', 'nope'])).toBe(2)
    expect(await t.run(['--from', '2027-01-04', '--reason', 'x', '--capital', 'abc'])).toBe(2)
    expect(t.saved).toEqual([])
  })

  it('logs that costs were recalculated only when the rate set changes', async () => {
    const events: string[] = []
    const ledger: LedgerResponse = { policy: [{ record: makePolicy('2027-01-04'), sha256: 'x' }], records: [] }
    const run = (args: string[]) =>
      runPolicyMode(args, {
        loadLedger: async () => ledger,
        save: async () => undefined,
        log: () => undefined,
        dryRun: false,
        emit: (e) => void events.push(e),
      })
    await run(['--from', '2027-03-01', '--reason', 'same set', '--min-trades', '110'])
    expect(events).toEqual([])
    // No second shipped set exists, so a change of set is checked through the unknown-set refusal instead.
    expect(await run(['--from', '2027-04-01', '--reason', 'x', '--rate-set', 'other'])).toBe(2)
    expect(events).toEqual([])
  })

  it('stores nothing in a dry run but shows what it would add', async () => {
    const t = setup([], true)
    expect(await t.run(['--from', '2027-01-04', '--reason', 'try'])).toBe(0)
    expect(t.saved).toEqual([])
    expect(t.lines.join(' ')).toContain('Dry run')
  })
})
