import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import { hashRecord } from '../../../src/lib/hash'
import { makeRanking, makeSelection } from '../../../src/engine/evaluation/__fixtures__/ledger'

// Look-ahead and tamper evidence at the write boundary (spec 003 FR-002, SC-002; contract: date rules).

const SECRET = 'scan-secret-for-tests'

function makeKv() {
  const store = new Map<string, string>()
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    put: vi.fn(async (k: string, v: string) => void store.set(k, v)),
    list: vi.fn(async (opts: { prefix?: string }) => ({
      keys: [...store.keys()]
        .filter((k) => k.startsWith(opts.prefix ?? ''))
        .sort()
        .map((name) => ({ name })),
      list_complete: true,
      cursor: '',
    })),
  }
}

let kv: ReturnType<typeof makeKv>
let env: Env

function post(path: string, body: unknown) {
  return new Request(`https://proxy.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://app.test', Authorization: `Bearer ${SECRET}` },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
  vi.spyOn(console, 'log').mockImplementation(() => {})
  kv = makeKv()
  env = {
    UPSTOX_CLIENT_ID: 'id',
    UPSTOX_CLIENT_SECRET: 'x',
    SCAN_SHARED_SECRET: SECRET,
    ALLOWED_ORIGINS: 'https://app.test',
    NIVESH_KV: kv,
  } as unknown as Env
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('look-ahead rule', () => {
  // The open of 2026-12-02 is 09:15 IST = 03:45 UTC.
  it('accepts a selection stamped one second before the open and refuses one stamped at the open', async () => {
    const before = makeSelection('2026-12-02', 'TCS', { generatedAt: '2026-12-02T03:44:59Z' })
    expect((await worker.fetch(post('/internal/evaluation/selection/2026-12-02', before), env)).status).toBe(200)

    kv.store.clear()
    const atOpen = makeSelection('2026-12-02', 'TCS', { generatedAt: '2026-12-02T03:45:00Z' })
    const res = await worker.fetch(post('/internal/evaluation/selection/2026-12-02', atOpen), env)
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('not_before_open')
    expect(kv.store.size).toBe(0)
  })

  it('refuses a ranking stamped after the open of the day it ranks', async () => {
    const late = makeRanking('2026-12-02', '2026-12-01', { generatedAt: '2026-12-02T05:00:00Z' })
    const res = await worker.fetch(post('/internal/evaluation/rank/2026-12-02', late), env)
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('generatedAt')
  })

  it('refuses a ranking whose basis day is not earlier than the ranked day', async () => {
    const res = await worker.fetch(
      post('/internal/evaluation/rank/2026-12-02', makeRanking('2026-12-02', '2026-12-02')),
      env,
    )
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('basedOnDate')
  })
})

describe('immutability', () => {
  it('a rewrite is refused and the stored hash still matches the stored record', async () => {
    const path = '/internal/evaluation/selection/2026-12-02'
    await worker.fetch(post(path, makeSelection('2026-12-02', 'TCS')), env)
    const rewrite = await worker.fetch(post(path, makeSelection('2026-12-02', 'INFY')), env)
    expect(rewrite.status).toBe(409)

    const stored = JSON.parse(kv.store.get('eval:selection:2026-12-02')!) as { symbol: string }
    expect(stored.symbol).toBe('TCS')
    expect(await hashRecord(stored)).toBe(kv.store.get('eval:hash:selection:2026-12-02'))
  })
})

describe('access and size limits (security.md: fail closed; api-design.md: size limits)', () => {
  const path = '/internal/evaluation/selection/2026-12-02'

  it('refuses every internal call when the Worker secret is unset, even with "Bearer undefined"', async () => {
    const unset = { ...env, SCAN_SHARED_SECRET: undefined } as unknown as Env
    for (const auth of ['Bearer undefined', 'Bearer ', 'Bearer']) {
      const request = new Request(`https://proxy.test${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: auth },
        body: JSON.stringify(makeSelection('2026-12-02')),
      })
      expect((await worker.fetch(request, unset)).status).toBe(401)
    }
    expect(kv.store.size).toBe(0)
  })

  it('refuses a body over the cap with 413 and stores nothing', async () => {
    const huge = { ...makeSelection('2026-12-02'), note: 'x'.repeat(300 * 1024) }
    const res = await worker.fetch(post(path, huge), env)
    expect(res.status).toBe(413)
    expect(kv.store.size).toBe(0)
  })

  it('refuses an oversized body even when no length is declared', async () => {
    const request = new Request(`https://proxy.test${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SECRET}` },
      body: new Blob([JSON.stringify({ note: 'x'.repeat(300 * 1024) })]).stream(),
      duplex: 'half',
    } as RequestInit)
    expect((await worker.fetch(request, env)).status).toBe(413)
  })
})
