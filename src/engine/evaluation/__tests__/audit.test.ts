import { describe, expect, it } from 'vitest'
import { auditLedger, formatAudit, type LedgerRecordEntry } from '../audit'
import { hashRecord } from '../../../lib/hash'
import { makeClosedDay, makePolicy, makeRanking, makeSelection, makeTradeDay } from '../__fixtures__/ledger'

// 2026-12-01 Tuesday, 2026-12-02 Wednesday, 2026-12-04 Friday, 2026-12-07 Monday.
const AFTER_SETTLE_WED = Date.parse('2026-12-02T12:00:00Z') // 17:30 IST, Wednesday
const BEFORE_SETTLE_WED = Date.parse('2026-12-02T11:00:00Z') // 16:30 IST, Wednesday

async function entry(kind: LedgerRecordEntry['kind'], date: string, record: unknown): Promise<LedgerRecordEntry> {
  return { kind, date, record, sha256: await hashRecord(record) }
}

async function fullDay(date: string, basedOn: string, symbol = 'TCS') {
  return [
    await entry('rank', date, makeRanking(date, basedOn)),
    await entry('selection', date, makeSelection(date, symbol)),
    await entry('trade', date, makeTradeDay(date, symbol)),
  ]
}

async function cleanLedger() {
  const policy = [{ record: makePolicy('2026-12-01'), sha256: await hashRecord(makePolicy('2026-12-01')) }]
  const records = [...(await fullDay('2026-12-01', '2026-11-30')), ...(await fullDay('2026-12-02', '2026-12-01'))]
  return { policy, records }
}

describe('integrity: stored records are unchanged since they were written (S1)', () => {
  it('passes a clean ledger', async () => {
    const result = await auditLedger({ ...(await cleanLedger()), nowMs: AFTER_SETTLE_WED })
    expect(result.findings).toEqual([])
    expect(result.daysDue).toBe(2)
    expect(result.daysRecorded).toBe(2)
  })

  it('flags a record changed after its hash was written, naming the date but not the values', async () => {
    const ledger = await cleanLedger()
    const original = ledger.records.find((r) => r.kind === 'selection' && r.date === '2026-12-02')!
    const tampered = { ...(original.record as object), symbol: 'SENTINEL-SYMBOL' }
    ledger.records = ledger.records.map((r) => (r === original ? { ...r, record: tampered } : r))

    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    const finding = result.findings.find((f) => f.code === 'hash_mismatch')
    expect(finding).toMatchObject({ severity: 'error', date: '2026-12-02' })
    expect(JSON.stringify(result.findings)).not.toContain('SENTINEL')
  })

  it('flags a record that has no stored hash', async () => {
    const ledger = await cleanLedger()
    ledger.records[0] = { ...ledger.records[0], sha256: null }
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.map((f) => f.code)).toContain('missing_hash')
  })

  it('flags a changed policy entry', async () => {
    const ledger = await cleanLedger()
    ledger.policy = [{ record: makePolicy('2026-12-01', { capital: 99999 }), sha256: ledger.policy[0].sha256 }]
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.some((f) => f.code === 'hash_mismatch' && f.detail.includes('policy'))).toBe(true)
  })

  it('flags a record that no longer passes validation, with field paths only', async () => {
    const ledger = await cleanLedger()
    const bad = { ...makeTradeDay('2026-12-02'), settledAt: 'SENTINEL-NOT-A-TIME' }
    ledger.records = ledger.records.map((r) =>
      r.kind === 'trade' && r.date === '2026-12-02' ? { ...r, record: bad, sha256: r.sha256 } : r,
    )
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    const invalid = result.findings.find((f) => f.code === 'invalid_record')
    expect(invalid?.detail).toContain('settledAt')
    expect(JSON.stringify(result.findings)).not.toContain('SENTINEL')
  })

  it('flags a record stored under a different date than it states', async () => {
    const ledger = await cleanLedger()
    ledger.records.push(await entry('selection', '2026-12-03', makeSelection('2026-12-02')))
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.some((f) => f.code === 'key_date_mismatch' && f.date === '2026-12-03')).toBe(true)
  })
})

describe('look-ahead and consistency', () => {
  it('flags a selection stamped at or after the open', async () => {
    const ledger = await cleanLedger()
    const late = makeSelection('2026-12-02', 'TCS', { generatedAt: '2026-12-02T03:45:00Z' })
    ledger.records = [
      ...ledger.records.filter((r) => !(r.kind === 'selection' && r.date === '2026-12-02')),
      await entry('selection', '2026-12-02', late),
    ]
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.some((f) => f.code === 'lookahead_generated_after_open' && f.date === '2026-12-02')).toBe(
      true,
    )
  })

  it('flags a ranking stamped after the open of its day', async () => {
    const ledger = await cleanLedger()
    const late = makeRanking('2026-12-02', '2026-12-01', { generatedAt: '2026-12-02T06:00:00Z' })
    ledger.records = [
      ...ledger.records.filter((r) => !(r.kind === 'rank' && r.date === '2026-12-02')),
      await entry('rank', '2026-12-02', late),
    ]
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.some((f) => f.code === 'lookahead_generated_after_open')).toBe(true)
  })

  it('flags a ranking built on a basis day that is not earlier (it fails validation)', async () => {
    const ledger = await cleanLedger()
    const same = makeRanking('2026-12-02', '2026-12-02')
    ledger.records = ledger.records.map((r) =>
      r.kind === 'rank' && r.date === '2026-12-02' ? { ...r, record: same, sha256: null } : r,
    )
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.some((f) => f.code === 'invalid_record' && f.detail.includes('basedOnDate'))).toBe(true)
  })

  it('flags a selection whose cited ranking is not stored', async () => {
    const ledger = await cleanLedger()
    ledger.records = ledger.records.filter((r) => !(r.kind === 'rank' && r.date === '2026-12-02'))
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    expect(result.findings.some((f) => f.code === 'missing_rank_ref')).toBe(true)
  })

  it('flags a trade in a different stock from the selection, and a trade with no selection', async () => {
    const ledger = await cleanLedger()
    ledger.records = ledger.records.map((r) =>
      r.kind === 'trade' && r.date === '2026-12-02'
        ? { ...r, record: makeTradeDay('2026-12-02', 'INFY'), sha256: null }
        : r,
    )
    ledger.records = ledger.records.filter((r) => !(r.kind === 'selection' && r.date === '2026-12-01'))
    const result = await auditLedger({ ...ledger, nowMs: AFTER_SETTLE_WED })
    const codes = result.findings.map((f) => f.code)
    expect(codes).toContain('symbol_mismatch')
    expect(codes).toContain('trade_without_selection')
  })
})

describe('gaps: a trading day with no record is never silent (G1, SC-001)', () => {
  it('flags every due weekday that has no day record as an error', async () => {
    const policy = [{ record: makePolicy('2026-12-01'), sha256: await hashRecord(makePolicy('2026-12-01')) }]
    const records = await fullDay('2026-12-01', '2026-11-30')
    const result = await auditLedger({ policy, records, nowMs: Date.parse('2026-12-03T12:00:00Z') }) // Thu evening
    const missing = result.findings.filter((f) => f.code === 'missing_day')
    expect(missing.map((f) => f.date)).toEqual(['2026-12-02', '2026-12-03'])
    expect(missing.every((f) => f.severity === 'error')).toBe(true)
    expect(result.daysDue).toBe(3)
    expect(result.daysRecorded).toBe(1)
  })

  it('does not expect records for a weekend', async () => {
    const policy = [{ record: makePolicy('2026-12-04'), sha256: await hashRecord(makePolicy('2026-12-04')) }]
    const records = [...(await fullDay('2026-12-04', '2026-12-03')), ...(await fullDay('2026-12-07', '2026-12-04'))]
    const result = await auditLedger({ policy, records, nowMs: Date.parse('2026-12-07T12:30:00Z') }) // Mon evening
    expect(result.findings).toEqual([])
    expect(result.daysDue).toBe(2)
  })

  it('does not expect today until settlement is due (17:00 IST)', async () => {
    const policy = [{ record: makePolicy('2026-12-01'), sha256: await hashRecord(makePolicy('2026-12-01')) }]
    const records = await fullDay('2026-12-01', '2026-11-30')
    const early = await auditLedger({ policy, records, nowMs: BEFORE_SETTLE_WED })
    expect(early.findings.filter((f) => f.code === 'missing_day')).toEqual([])
    const late = await auditLedger({ policy, records, nowMs: AFTER_SETTLE_WED })
    expect(late.findings.filter((f) => f.code === 'missing_day').map((f) => f.date)).toEqual(['2026-12-02'])
  })

  it('counts a closed day (holiday) as recorded', async () => {
    const policy = [{ record: makePolicy('2026-12-01'), sha256: await hashRecord(makePolicy('2026-12-01')) }]
    const records = [
      ...(await fullDay('2026-12-01', '2026-11-30')),
      await entry('rank', '2026-12-02', makeRanking('2026-12-02', '2026-12-01')),
      await entry('selection', '2026-12-02', makeSelection('2026-12-02')),
      await entry('trade', '2026-12-02', makeClosedDay('2026-12-02')),
    ]
    const result = await auditLedger({ policy, records, nowMs: AFTER_SETTLE_WED })
    expect(result.findings).toEqual([])
    expect(result.daysRecorded).toBe(2)
  })

  it('reports a missing selection or ranking as a warning, not an error', async () => {
    const policy = [{ record: makePolicy('2026-12-01'), sha256: await hashRecord(makePolicy('2026-12-01')) }]
    const records = [await entry('trade', '2026-12-01', makeClosedDay('2026-12-01'))]
    const result = await auditLedger({ policy, records, nowMs: Date.parse('2026-12-01T12:00:00Z') })
    const codes = result.findings.map((f) => `${f.severity}:${f.code}`)
    expect(codes).toContain('warning:missing_selection')
    expect(codes).toContain('warning:missing_rank')
    expect(result.findings.some((f) => f.severity === 'error')).toBe(false)
  })

  it('starts at the earliest record while no policy entry exists (shadow run)', async () => {
    const records = await fullDay('2026-12-01', '2026-11-30')
    const result = await auditLedger({ policy: [], records, nowMs: Date.parse('2026-12-03T12:00:00Z') })
    expect(result.findings.filter((f) => f.code === 'missing_day').map((f) => f.date)).toEqual([
      '2026-12-02',
      '2026-12-03',
    ])
  })

  it('an empty ledger with no policy has nothing due and no findings', async () => {
    const result = await auditLedger({ policy: [], records: [], nowMs: AFTER_SETTLE_WED })
    expect(result).toEqual({ findings: [], daysDue: 0, daysRecorded: 0 })
  })
})

describe('formatAudit', () => {
  it('fails on any error and passes on warnings only', async () => {
    const policy = [{ record: makePolicy('2026-12-01'), sha256: await hashRecord(makePolicy('2026-12-01')) }]
    const warnOnly = await auditLedger({
      policy,
      records: [await entry('trade', '2026-12-01', makeClosedDay('2026-12-01'))],
      nowMs: Date.parse('2026-12-01T12:00:00Z'),
    })
    expect(formatAudit(warnOnly).failed).toBe(false)

    const withGap = await auditLedger({ policy, records: [], nowMs: Date.parse('2026-12-01T12:00:00Z') })
    const out = formatAudit(withGap)
    expect(out.failed).toBe(true)
    expect(out.text).toContain('0 of 1 due trading days')
    expect(out.text).toContain('missing_day')
  })
})
