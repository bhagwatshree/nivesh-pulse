// Evaluation ledger routes (spec 003, contracts/evaluation-endpoints.md).
//
// Records are written once: a second write for the same kind and date is refused with 409
// and changes nothing. Each record is stored with a SHA-256 of its canonical JSON under a
// separate key, so `eval:audit` can later show that a stored record is unchanged since it
// was written (spec FR-002, SC-002).
//
// Limits to know: Workers KV has no compare-and-set and replicates with a short delay, so
// "write once" is enforced by a read-then-write check. The jobs write one record per kind
// per day, so a race is not expected, and the stored hash makes a later change visible.
// It does not stop someone with direct access to the KV namespace who rewrites both keys.

import type { ZodType } from 'zod'
import {
  DayRecordSchema,
  KINDS,
  PolicyEntrySchema,
  RECORD_SCHEMAS,
  RankingSchema,
  SelectionSchema,
  type RecordKind,
} from '../../../src/lib/evaluationSchemas'
import { isBeforeOpen, isValidDate, istDateOf } from '../../../src/engine/evaluation/calendar'
import { hashRecord } from '../../../src/lib/hash'
import { parseBody, readStored, type IssueSummary } from '../../../src/lib/validate'
import { isAuthorizedBearer } from './auth'
import type { Env } from './index'

const RECORD_PREFIX: Record<RecordKind, string> = {
  rank: 'eval:rank:',
  selection: 'eval:selection:',
  entry: 'eval:entry:',
  exit: 'eval:exit:',
  trade: 'eval:trade:',
}
const POLICY_PREFIX = 'eval:policy:'
const hashKey = (scope: string, id: string) => `eval:hash:${scope}:${id}`
const FETCH_CHUNK = 25

type Cors = HeadersInit

function json(body: unknown, status: number, cors: Cors, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors, ...extra },
  })
}

function invalid(issues: IssueSummary[], cors: Cors): Response {
  return json({ error: 'invalid_request', issues }, 400, cors)
}

function isAuthorized(request: Request, env: Env): boolean {
  return isAuthorizedBearer(request.headers.get('Authorization'), env.SCAN_SHARED_SECRET)
}

async function listKeys(kv: KVNamespace, prefix: string): Promise<string[]> {
  const keys: string[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await kv.list({ prefix, cursor })
    for (const k of page.keys) keys.push(k.name)
    if (page.list_complete) break
    cursor = page.cursor
  }
  return keys.sort()
}

/** Runs `fn` over `items` in small batches so one request never fans out into hundreds of reads at once. */
async function inChunks<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += FETCH_CHUNK) {
    out.push(...(await Promise.all(items.slice(i, i + FETCH_CHUNK).map(fn))))
  }
  return out
}

async function storeOnce(
  kv: KVNamespace,
  key: string,
  hashKeyName: string,
  value: unknown,
  cors: Cors,
): Promise<Response> {
  if ((await kv.get(key)) !== null) return json({ error: 'already_exists' }, 409, cors)
  const text = JSON.stringify(value)
  // Hash what a reader will get back (the round-tripped JSON), not the in-memory object.
  const sha256 = await hashRecord(JSON.parse(text))
  await kv.put(key, text)
  await kv.put(hashKeyName, sha256)
  return json({ status: 'ok', sha256 }, 200, cors)
}

/** The earliest an entry (first 5-minute bar, ends 09:20) or an exit (15:10 bar, ends 15:15) can be recorded. */
function barEndMs(date: string, kind: 'entry' | 'exit'): number {
  return Date.parse(`${date}T${kind === 'entry' ? '09:20' : '15:15'}:00+05:30`)
}

/** A ranking of 50 stocks is about 10 KB; 256 KB leaves ample room and stops an oversized write early. */
export const MAX_BODY_BYTES = 256 * 1024

type Body = { ok: true; body: unknown } | { ok: false; tooLarge?: true }

async function readJson(request: Request): Promise<Body> {
  const declared = Number(request.headers.get('Content-Length'))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { ok: false, tooLarge: true }
  try {
    const text = await request.text()
    // The header can be absent or wrong, so the real length is checked too.
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return { ok: false, tooLarge: true }
    return { ok: true, body: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

const badBody = (raw: Extract<Body, { ok: false }>, cors: Cors): Response =>
  raw.tooLarge ? json({ error: 'payload_too_large' }, 413, cors) : json({ error: 'invalid_json' }, 400, cors)

async function writeRecord(
  kind: RecordKind,
  date: string,
  request: Request,
  env: Env,
  cors: Cors,
  nowMs: number,
): Promise<Response> {
  if (!isValidDate(date)) return invalid([{ path: 'date', code: 'invalid_date' }], cors)
  const raw = await readJson(request)
  if (!raw.ok) return badBody(raw, cors)

  const parsed = parseBody(RECORD_SCHEMAS[kind] as ZodType<Record<string, unknown>>, raw.body)
  if (!parsed.ok) return invalid(parsed.issues, cors)
  const record = parsed.data

  if (record.date !== date) return invalid([{ path: 'date', code: 'mismatch' }], cors)
  if (kind === 'trade' || kind === 'entry' || kind === 'exit') {
    if (date > istDateOf(nowMs)) return invalid([{ path: 'date', code: 'in_future' }], cors)
    // An entry or exit is only valid once the bar it uses has finished, so it cannot be stamped early.
    if (kind !== 'trade' && Date.parse(String(record.recordedAt)) < barEndMs(date, kind))
      return invalid([{ path: 'recordedAt', code: 'too_early' }], cors)
  } else if (!isBeforeOpen(date, String(record.generatedAt))) {
    // The look-ahead rule: a ranking or selection stamped at or after the open cannot be trusted.
    return invalid([{ path: 'generatedAt', code: 'not_before_open' }], cors)
  }

  const response = await storeOnce(env.NIVESH_KV, RECORD_PREFIX[kind] + date, hashKey(kind, date), record, cors)
  if (response.status === 200) console.log(JSON.stringify({ event: 'evaluation.stored', kind }))
  return response
}

async function writePolicy(request: Request, env: Env, cors: Cors): Promise<Response> {
  const raw = await readJson(request)
  if (!raw.ok) return badBody(raw, cors)
  const parsed = parseBody(PolicyEntrySchema, raw.body)
  if (!parsed.ok) return invalid(parsed.issues, cors)

  const existing = await listKeys(env.NIVESH_KV, POLICY_PREFIX)
  const latest = existing[existing.length - 1]?.slice(POLICY_PREFIX.length)
  // Append-only: a change takes effect from a later date and never rewrites an earlier entry.
  if (latest !== undefined && parsed.data.effectiveFrom <= latest)
    return invalid([{ path: 'effectiveFrom', code: 'not_later' }], cors)

  const response = await storeOnce(
    env.NIVESH_KV,
    POLICY_PREFIX + parsed.data.effectiveFrom,
    hashKey('policy', parsed.data.effectiveFrom),
    parsed.data,
    cors,
  )
  if (response.status === 200) console.log(JSON.stringify({ event: 'evaluation.stored', kind: 'policy' }))
  return response
}

/** Every stored record with its stored hash, for the audit. Unparseable values come back as `null` so the audit can report them. */
async function ledger(env: Env, cors: Cors): Promise<Response> {
  const kv = env.NIVESH_KV
  const parse = (text: string | null): unknown => {
    if (text === null) return null
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  const policyKeys = await listKeys(kv, POLICY_PREFIX)
  const policy = await inChunks(policyKeys, async (key) => {
    const id = key.slice(POLICY_PREFIX.length)
    const [value, sha256] = await Promise.all([kv.get(key), kv.get(hashKey('policy', id))])
    return { record: parse(value), sha256 }
  })

  const records: { kind: RecordKind; date: string; record: unknown; sha256: string | null }[] = []
  for (const kind of KINDS) {
    const keys = await listKeys(kv, RECORD_PREFIX[kind])
    records.push(
      ...(await inChunks(keys, async (key) => {
        const date = key.slice(RECORD_PREFIX[kind].length)
        const [value, sha256] = await Promise.all([kv.get(key), kv.get(hashKey(kind, date))])
        return { kind, date, record: parse(value), sha256 }
      })),
    )
  }
  return json({ policy, records }, 200, cors, { 'Cache-Control': 'no-store' })
}

export async function handleEvaluationInternal(
  request: Request,
  url: URL,
  env: Env,
  cors: Cors,
  nowMs: number = Date.now(),
): Promise<Response> {
  if (!isAuthorized(request, env)) return json({ error: 'unauthorized' }, 401, cors)
  const path = url.pathname.slice('/internal/evaluation/'.length)

  if (path === 'ledger' && request.method === 'GET') return ledger(env, cors)
  if (path === 'policy' && request.method === 'POST') return writePolicy(request, env, cors)

  const match = /^(rank|selection|entry|exit|trade)\/([^/]+)$/.exec(path)
  if (!match) return json({ error: 'not_found' }, 404, cors)
  const kind = match[1] as RecordKind
  const date = match[2]
  if (request.method === 'GET') {
    if (!isValidDate(date)) return invalid([{ path: 'date', code: 'invalid_date' }], cors)
    const raw = await env.NIVESH_KV.get(RECORD_PREFIX[kind] + date)
    return new Response(raw ?? 'null', { status: 200, headers: { 'Content-Type': 'application/json', ...cors } })
  }
  if (request.method === 'POST') return writeRecord(kind, date, request, env, cors, nowMs)
  return json({ error: 'method_not_allowed' }, 405, cors)
}

/**
 * Public, read-only view for the Track record screen: simulated trades and public market data
 * only, no tokens or account data. A stored record that fails validation is skipped and logged.
 */
export async function handleEvaluationReport(env: Env, cors: Cors): Promise<Response> {
  const kv = env.NIVESH_KV
  const policyKeys = await listKeys(kv, POLICY_PREFIX)
  const policy = (
    await inChunks(policyKeys, async (key) => readStored(PolicyEntrySchema, await kv.get(key), 'eval:policy:'))
  ).filter((p) => p !== undefined)

  const dayKeys = await listKeys(kv, RECORD_PREFIX.trade)
  const days = (
    await inChunks(dayKeys, async (key) => readStored(DayRecordSchema, await kv.get(key), RECORD_PREFIX.trade))
  ).filter((d) => d !== undefined)

  const selectionKeys = await listKeys(kv, RECORD_PREFIX.selection)
  const selections = (
    await inChunks(selectionKeys, async (key) =>
      readStored(SelectionSchema, await kv.get(key), RECORD_PREFIX.selection),
    )
  ).filter((s) => s !== undefined)

  // Only the most recent ranking, to keep the response small.
  const rankKeys = await listKeys(kv, RECORD_PREFIX.rank)
  const latestRank = rankKeys[rankKeys.length - 1]
  const rankText = latestRank ? await kv.get(latestRank) : null
  const ranking = readStored(RankingSchema, rankText, RECORD_PREFIX.rank)
  const rankings = ranking === undefined ? [] : [ranking]

  return json({ policy, days, selections, rankings }, 200, cors, { 'Cache-Control': 'no-store' })
}
