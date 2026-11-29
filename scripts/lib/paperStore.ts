// Reads/writes the paper-trading ledger in the Worker's KV
// (/internal/paper/{state,history}). Shared by the scan and the report.

import type { PaperBook, PaperDayState, BookSummary } from '../../src/engine/paperTrader'
import { limitedFetch } from '../../src/lib/http'
import { PAPER_SCHEMAS } from '../../src/lib/paperSchemas'
import { summarizeIssues } from '../../src/lib/validate'

// Every outbound call has a hard limit (spec 002, contracts/outbound-call-policy.md).
const proxyFetch = limitedFetch('proxy', 10000)

export const PROXY_URL = process.env.PROXY_URL ?? 'https://nivesh-pulse-upstox-proxy.bhagwatshree.workers.dev'

export interface DayRecord {
  date: string
  ticks: number
  firstTickAt: string | null
  lastTickAt: string | null
  macroLevel: string | null
  summaries: BookSummary[]
  books: Record<string, PaperBook>
  reported: boolean
}

function headers(secret: string) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` }
}

export async function loadPaper<T>(name: 'state' | 'history', secret: string): Promise<T | null> {
  const response = await proxyFetch(`${PROXY_URL}/internal/paper/${name}`, { headers: headers(secret) })
  if (!response.ok) throw new Error(`Loading paper ${name} failed: HTTP ${response.status}`)
  const value: unknown = await response.json()
  if (value === null) return null
  // Fail visibly rather than treat an invalid ledger as absent: the next save would
  // otherwise overwrite the real history with an empty one.
  const checked = PAPER_SCHEMAS[name].safeParse(value)
  if (!checked.success)
    throw new Error(
      `Stored paper ${name} failed validation (${summarizeIssues(checked.error)
        .map((i) => i.path || 'root')
        .join(', ')})`,
    )
  return value as T
}

export async function savePaper(name: 'state' | 'history', value: unknown, secret: string): Promise<void> {
  const response = await proxyFetch(`${PROXY_URL}/internal/paper/${name}`, {
    method: 'POST',
    headers: headers(secret),
    body: JSON.stringify(value),
  })
  if (!response.ok) throw new Error(`Saving paper ${name} failed: HTTP ${response.status}`)
}

export type { PaperDayState }
