// Reads and writes the evaluation ledger through the proxy (spec 003, contracts/evaluation-endpoints.md).
// A stored ledger that does not have the expected shape fails visibly: an unreadable ledger must
// never be treated as an empty one.

import {
  LedgerResponseSchema,
  type LedgerResponse,
  type PolicyEntry,
  type RecordKind,
} from '../../src/lib/evaluationSchemas'
import { limitedFetch } from '../../src/lib/http'
import { parseUpstream } from '../../src/lib/validate'
import { PROXY_URL } from './paperStore'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const proxyFetch = limitedFetch('proxy', 10000)

/** The proxy refused to overwrite a record that is already stored (write-once rule). */
export class RecordExistsError extends Error {
  constructor(what: string) {
    super(`${what} is already stored and cannot be replaced`)
    this.name = 'RecordExistsError'
  }
}

function headers(secret: string) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` }
}

export async function loadLedger(secret: string): Promise<LedgerResponse> {
  const response = await proxyFetch(`${PROXY_URL}/internal/evaluation/ledger`, { headers: headers(secret) })
  if (!response.ok) throw new Error(`Loading the evaluation ledger failed: HTTP ${response.status}`)
  return parseUpstream(LedgerResponseSchema, await response.json(), 'proxy.evaluation.ledger')
}

async function post(path: string, body: unknown, secret: string, what: string): Promise<string> {
  const response = await proxyFetch(`${PROXY_URL}${path}`, {
    method: 'POST',
    headers: headers(secret),
    body: JSON.stringify(body),
  })
  if (response.status === 409) throw new RecordExistsError(what)
  if (!response.ok) throw new Error(`Saving ${what} failed: HTTP ${response.status}`)
  const result = (await response.json()) as { sha256?: unknown }
  return typeof result.sha256 === 'string' ? result.sha256 : ''
}

/** Stores one ranking, selection or day record. Returns the hash the proxy stored with it. */
export function saveRecord(kind: RecordKind, date: string, record: unknown, secret: string): Promise<string> {
  return post(`/internal/evaluation/${kind}/${date}`, record, secret, `${kind} record for ${date}`)
}

export function savePolicyEntry(entry: PolicyEntry, secret: string): Promise<string> {
  return post('/internal/evaluation/policy', entry, secret, `policy entry for ${entry.effectiveFrom}`)
}
