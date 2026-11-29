// The `eval:audit` mode: load the ledger, run the audit, print it, return the process exit code.
// Kept apart from the CLI entry so it can be tested without a network or a process exit.

import {
  auditLedger,
  formatAudit,
  type LedgerPolicyEntry,
  type LedgerRecordEntry,
} from '../../src/engine/evaluation/audit'
import type { LedgerResponse } from '../../src/lib/evaluationSchemas'

export interface AuditRunDeps {
  loadLedger: () => Promise<LedgerResponse>
  nowMs: number
  log: (line: string) => void
}

/** 0 = clean or warnings only, 1 = at least one error finding. */
export async function runAuditMode(deps: AuditRunDeps): Promise<number> {
  const ledger = await deps.loadLedger()
  const result = await auditLedger({
    policy: ledger.policy as LedgerPolicyEntry[],
    records: ledger.records as LedgerRecordEntry[],
    nowMs: deps.nowMs,
  })
  const { text, failed } = formatAudit(result)
  deps.log(text)
  return failed ? 1 : 0
}
