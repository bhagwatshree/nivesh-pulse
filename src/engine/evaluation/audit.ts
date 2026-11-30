// Read-only audit of the evaluation ledger (spec 003: SC-001, SC-002, FR-002, FR-007).
//
// It answers four questions without changing anything:
//  1. Is every stored record unchanged since it was written? (stored hash vs recomputed hash)
//  2. Does every record still have the shape the rules require?
//  3. Was any ranking or selection built with information from the day it was used for?
//  4. Is any trading day missing its record? (a silent gap would hide lost days)
//
// Findings carry dates and codes only, never record values.

import { RECORD_SCHEMAS, type RecordKind } from '../../lib/evaluationSchemas'
import { hashRecord } from '../../lib/hash'
import { summarizeIssues } from '../../lib/validate'
import { isBeforeOpen, lastDueDay, weekdaysBetween } from './calendar'

export interface LedgerRecordEntry {
  kind: RecordKind
  date: string
  record: unknown
  sha256: string | null
}

export interface LedgerPolicyEntry {
  record: unknown
  sha256: string | null
}

export type AuditCode =
  | 'missing_hash'
  | 'hash_mismatch'
  | 'invalid_record'
  | 'key_date_mismatch'
  | 'lookahead_generated_after_open'
  | 'missing_rank_ref'
  | 'symbol_mismatch'
  | 'trade_without_selection'
  | 'missing_day'
  | 'missing_selection'
  | 'missing_rank'

export interface Finding {
  severity: 'error' | 'warning'
  code: AuditCode
  date?: string
  detail: string
}

export interface AuditInput {
  policy: LedgerPolicyEntry[]
  records: LedgerRecordEntry[]
  nowMs: number
}

export interface AuditResult {
  findings: Finding[]
  /** Weekdays from the evaluation start up to the latest day whose settlement is due. */
  daysDue: number
  /** Of those, how many have a day record (trade, no-trade or closed). */
  daysRecorded: number
}

const SCHEMAS = RECORD_SCHEMAS

async function checkHash(
  label: string,
  date: string | undefined,
  record: unknown,
  sha256: string | null,
  out: Finding[],
): Promise<void> {
  if (sha256 === null) {
    out.push({ severity: 'error', code: 'missing_hash', date, detail: `${label}: no stored hash` })
    return
  }
  if (record === null || record === undefined) return // reported as invalid_record
  if ((await hashRecord(record)) !== sha256)
    out.push({
      severity: 'error',
      code: 'hash_mismatch',
      date,
      detail: `${label}: stored record differs from the hash written with it`,
    })
}

export async function auditLedger(input: AuditInput): Promise<AuditResult> {
  const findings: Finding[] = []
  const byKind = {
    rank: new Map<string, unknown>(),
    selection: new Map<string, unknown>(),
    entry: new Map<string, unknown>(),
    exit: new Map<string, unknown>(),
    trade: new Map<string, unknown>(),
  }

  // 1 and 2: unchanged since written, and still well formed.
  for (const entry of input.records) {
    const label = `${entry.kind} ${entry.date}`
    await checkHash(label, entry.date, entry.record, entry.sha256, findings)

    const parsed = SCHEMAS[entry.kind].safeParse(entry.record)
    if (!parsed.success) {
      const paths = summarizeIssues(parsed.error)
        .map((i) => i.path || 'root')
        .join(', ')
      findings.push({
        severity: 'error',
        code: 'invalid_record',
        date: entry.date,
        detail: `${label}: failed validation (${paths})`,
      })
      continue
    }
    const record = parsed.data as { date: string }
    if (record.date !== entry.date)
      findings.push({
        severity: 'error',
        code: 'key_date_mismatch',
        date: entry.date,
        detail: `${label}: stored under a different date than it says`,
      })
    byKind[entry.kind].set(entry.date, record)
  }
  for (const [index, entry] of input.policy.entries()) {
    await checkHash(`policy entry ${index + 1}`, undefined, entry.record, entry.sha256, findings)
  }

  // 3: look-ahead and consistency between the three record kinds.
  for (const [date, rank] of byKind.rank) {
    const r = rank as { generatedAt: string }
    if (!isBeforeOpen(date, r.generatedAt))
      findings.push({
        severity: 'error',
        code: 'lookahead_generated_after_open',
        date,
        detail: `ranking ${date}: stamped at or after the open`,
      })
  }
  for (const [date, selection] of byKind.selection) {
    const s = selection as { generatedAt: string; status: string; symbol?: string; rankRef?: string }
    if (!isBeforeOpen(date, s.generatedAt))
      findings.push({
        severity: 'error',
        code: 'lookahead_generated_after_open',
        date,
        detail: `selection ${date}: stamped at or after the open`,
      })
    if (s.status === 'selected' && s.rankRef !== undefined && !byKind.rank.has(s.rankRef.replace(/^eval:rank:/, '')))
      findings.push({
        severity: 'error',
        code: 'missing_rank_ref',
        date,
        detail: `selection ${date}: the ranking it cites is not stored`,
      })
  }
  // An entry or exit must be for the stock that was selected that day.
  for (const kind of ['entry', 'exit'] as const) {
    for (const [date, rec] of byKind[kind]) {
      const selection = byKind.selection.get(date) as { status: string; symbol?: string } | undefined
      if (!selection || selection.status !== 'selected')
        findings.push({
          severity: 'error',
          code: 'trade_without_selection',
          date,
          detail: `${kind} ${date}: no stored selection for that day`,
        })
      else if (selection.symbol !== (rec as { symbol: string }).symbol)
        findings.push({
          severity: 'error',
          code: 'symbol_mismatch',
          date,
          detail: `${kind} ${date}: recorded for a different stock from the one selected`,
        })
    }
  }
  for (const [date, day] of byKind.trade) {
    const d = day as { kind: string; trade?: { symbol: string } }
    if (d.kind !== 'trade') continue
    const selection = byKind.selection.get(date) as { status: string; symbol?: string } | undefined
    if (!selection || selection.status !== 'selected')
      findings.push({
        severity: 'error',
        code: 'trade_without_selection',
        date,
        detail: `trade ${date}: no stored selection for that day`,
      })
    else if (selection.symbol !== d.trade?.symbol)
      findings.push({
        severity: 'error',
        code: 'symbol_mismatch',
        date,
        detail: `trade ${date}: traded a different stock from the one selected`,
      })
  }

  // 4: no silent gaps. Start at the first policy entry (or the earliest record while still in shadow),
  // end at the latest weekday whose settlement is due.
  const policyStarts = input.policy
    .map((p) => (p.record as { effectiveFrom?: unknown } | null)?.effectiveFrom)
    .filter((v): v is string => typeof v === 'string')
    .sort()
  const allDates = input.records.map((r) => r.date).sort()
  const start = policyStarts[0] ?? allDates[0]
  let daysDue = 0
  let daysRecorded = 0
  if (start !== undefined) {
    const due = weekdaysBetween(start, lastDueDay(input.nowMs))
    const dayRecordDates = new Set(input.records.filter((r) => r.kind === 'trade').map((r) => r.date))
    daysDue = due.length
    for (const date of due) {
      if (dayRecordDates.has(date)) daysRecorded++
      else
        findings.push({
          severity: 'error',
          code: 'missing_day',
          date,
          detail: `${date}: no day record (the settle job did not store one)`,
        })
      if (!byKind.selection.has(date))
        findings.push({ severity: 'warning', code: 'missing_selection', date, detail: `${date}: no selection record` })
      if (!byKind.rank.has(date))
        findings.push({ severity: 'warning', code: 'missing_rank', date, detail: `${date}: no ranking record` })
    }
  }

  findings.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.code.localeCompare(b.code))
  return { findings, daysDue, daysRecorded }
}

/** Human-readable report; exit-code policy: any `error` finding fails the audit. */
export function formatAudit(result: AuditResult): { text: string; failed: boolean } {
  const errors = result.findings.filter((f) => f.severity === 'error')
  const warnings = result.findings.filter((f) => f.severity === 'warning')
  const lines = [
    `Audit: ${result.daysRecorded} of ${result.daysDue} due trading days have a day record; ${errors.length} error(s), ${warnings.length} warning(s).`,
    ...result.findings.map((f) => `  ${f.severity.toUpperCase()} ${f.code}: ${f.detail}`),
  ]
  return { text: lines.join('\n'), failed: errors.length > 0 }
}
