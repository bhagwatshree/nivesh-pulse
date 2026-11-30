import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import { hashRecord } from '../../../src/lib/hash'
import {
  makeClosedDay,
  makePolicy,
  makeRanking,
  makeSelection,
  makeTradeDay,
  omit,
} from '../../../src/engine/evaluation/__fixtures__/ledger'

// Evaluation routes (spec 003, contracts/evaluation-endpoints.md): write-once records with a
// stored hash, safe validation errors, an authenticated ledger and a public read-only report.

const SECRET = 'scan-secret-for-tests'
const SENTINEL = 'SENTINEL-VALUE-MUST-NOT-LEAK'
const NOW = '2026-12-02T12:00:00Z' // Wednesday 17:30 IST

function makeKv(pageSize = 1000) {
  const store = new Map<string, string>()
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    put: vi.fn(async (k: string, v: string) => void store.set(k, v)),
    list: vi.fn(async (opts: { prefix?: string; cursor?: string }) => {
      const all = [...store.keys()].filter((k) => k.startsWith(opts.prefix ?? '')).sort()
      const start = opts.cursor ? Number(opts.cursor) : 0
      const page = all.slice(start, start + pageSize)
      const done = start + pageSize >= all.length
      return { keys: page.map((name) => ({ name })), list_complete: done, cursor: done ? '' : String(start + pageSize) }
    }),
  }
}

function makeEnv(kv: ReturnType<typeof makeKv>): Env {
  return {
    UPSTOX_CLIENT_ID: 'id',
    UPSTOX_CLIENT_SECRET: 'client-secret-for-tests',
    SCAN_SHARED_SECRET: SECRET,
    ALLOWED_ORIGINS: 'https://app.test',
    NIVESH_KV: kv,
  } as unknown as Env
}

function post(path: string, body: unknown, auth = true) {
  return new Request(`https://proxy.test${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://app.test',
      ...(auth ? { Authorization: `Bearer ${SECRET}` } : {}),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}
function get(path: string, auth = true) {
  return new Request(`https://proxy.test${path}`, {
    headers: { Origin: 'https://app.test', ...(auth ? { Authorization: `Bearer ${SECRET}` } : {}) },
  })
}

let kv: ReturnType<typeof makeKv>
let env: Env
let warn: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW))
  vi.spyOn(console, 'log').mockImplementation(() => {})
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  kv = makeKv()
  env = makeEnv(kv)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('writes', () => {
  it('refuses a write without the secret', async () => {
    const res = await worker.fetch(
      post('/internal/evaluation/trade/2026-12-01', makeTradeDay('2026-12-01'), false),
      env,
    )
    expect(res.status).toBe(401)
    expect(kv.put).not.toHaveBeenCalled()
  })

  it('stores a valid record and its hash under separate keys', async () => {
    const record = makeRanking('2026-12-02', '2026-12-01')
    const res = await worker.fetch(post('/internal/evaluation/rank/2026-12-02', record), env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { status: string; sha256: string }
    expect(body.status).toBe('ok')
    const stored = JSON.parse(kv.store.get('eval:rank:2026-12-02')!)
    expect(kv.store.get('eval:hash:rank:2026-12-02')).toBe(body.sha256)
    expect(await hashRecord(stored)).toBe(body.sha256)
  })

  it('refuses a second write for the same kind and date and leaves the first record unchanged', async () => {
    const path = '/internal/evaluation/selection/2026-12-02'
    expect((await worker.fetch(post(path, makeSelection('2026-12-02', 'TCS')), env)).status).toBe(200)
    const before = kv.store.get('eval:selection:2026-12-02')
    const hashBefore = kv.store.get('eval:hash:selection:2026-12-02')

    const again = await worker.fetch(post(path, makeSelection('2026-12-02', 'INFY')), env)
    expect(again.status).toBe(409)
    expect(await again.json()).toEqual({ error: 'already_exists' })
    expect(kv.store.get('eval:selection:2026-12-02')).toBe(before)
    expect(kv.store.get('eval:hash:selection:2026-12-02')).toBe(hashBefore)
  })

  it('rejects a bad body with paths and codes only, never values', async () => {
    const bad = { ...makeTradeDay('2026-12-01'), settledAt: SENTINEL }
    const res = await worker.fetch(post('/internal/evaluation/trade/2026-12-01', bad), env)
    expect(res.status).toBe(400)
    const text = await res.text()
    expect(text).toContain('invalid_request')
    expect(text).toContain('settledAt')
    expect(text).not.toContain(SENTINEL)
    expect(kv.put).not.toHaveBeenCalled()
  })

  it('rejects unparseable JSON, an invalid path date and a body date that does not match the path', async () => {
    expect((await worker.fetch(post('/internal/evaluation/trade/2026-12-01', '{nope'), env)).status).toBe(400)
    expect(
      (await worker.fetch(post('/internal/evaluation/trade/2026-13-45', makeTradeDay('2026-12-01')), env)).status,
    ).toBe(400)
    const mismatch = await worker.fetch(post('/internal/evaluation/trade/2026-12-01', makeTradeDay('2026-11-30')), env)
    expect(mismatch.status).toBe(400)
    expect(await mismatch.text()).toContain('mismatch')
  })

  it('rejects a day record dated in the future', async () => {
    const res = await worker.fetch(post('/internal/evaluation/trade/2026-12-03', makeClosedDay('2026-12-03')), env)
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('in_future')
  })

  describe('entry and exit records', () => {
    const entry = (recordedAt: string) => ({
      date: '2026-12-02',
      symbol: 'TCS',
      quantity: 2,
      entryBar: '09:15',
      entryPriceRaw: 3000,
      entryPrice: 3003,
      stopPrice: 2942.94,
      rateSetId: 'provisional-2026-11',
      slippageBps: 10,
      recordedAt,
    })
    const exit = (recordedAt: string) => ({
      date: '2026-12-02',
      symbol: 'TCS',
      exitBar: '15:10',
      exitPriceRaw: 3055.61,
      exitPrice: 3052.55,
      endedBy: 'close',
      recordedAt,
    })

    it('stores an entry once, with its hash, and refuses a rewrite', async () => {
      const path = '/internal/evaluation/entry/2026-12-02'
      expect((await worker.fetch(post(path, entry('2026-12-02T03:52:00Z')), env)).status).toBe(200)
      expect(kv.store.get('eval:hash:entry:2026-12-02')).toBeDefined()
      const before = kv.store.get('eval:entry:2026-12-02')
      expect((await worker.fetch(post(path, { ...entry('2026-12-02T03:53:00Z'), quantity: 9 }), env)).status).toBe(409)
      expect(kv.store.get('eval:entry:2026-12-02')).toBe(before)
    })

    it('stores an exit once and refuses a rewrite', async () => {
      const path = '/internal/evaluation/exit/2026-12-02'
      expect((await worker.fetch(post(path, exit('2026-12-02T09:47:00Z')), env)).status).toBe(200)
      expect((await worker.fetch(post(path, exit('2026-12-02T09:48:00Z')), env)).status).toBe(409)
    })

    it('refuses an entry stamped before its bar is complete (09:20 IST) and an exit before 15:15 IST', async () => {
      const early = await worker.fetch(
        post('/internal/evaluation/entry/2026-12-02', entry('2026-12-02T03:49:00Z')),
        env,
      )
      expect(early.status).toBe(400)
      expect(await early.text()).toContain('too_early')
      const earlyExit = await worker.fetch(
        post('/internal/evaluation/exit/2026-12-02', exit('2026-12-02T09:40:00Z')),
        env,
      )
      expect(earlyExit.status).toBe(400)
    })

    it('refuses an entry for a day in the future', async () => {
      const future = { ...entry('2026-12-03T03:52:00Z'), date: '2026-12-03' }
      expect((await worker.fetch(post('/internal/evaluation/entry/2026-12-03', future), env)).status).toBe(400)
    })

    it('lists entries and exits in the ledger', async () => {
      await worker.fetch(post('/internal/evaluation/entry/2026-12-02', entry('2026-12-02T03:52:00Z')), env)
      await worker.fetch(post('/internal/evaluation/exit/2026-12-02', exit('2026-12-02T09:47:00Z')), env)
      const body = (await (await worker.fetch(get('/internal/evaluation/ledger'), env)).json()) as {
        records: { kind: string }[]
      }
      expect(body.records.map((r) => r.kind).sort()).toEqual(['entry', 'exit'])
    })
  })

  it('writes only evaluation keys, never the existing paper ledger', async () => {
    await worker.fetch(post('/internal/evaluation/trade/2026-12-01', makeTradeDay('2026-12-01')), env)
    expect([...kv.store.keys()].every((k) => k.startsWith('eval:'))).toBe(true)
  })

  it('never sets an expiry on a stored record (records are kept)', async () => {
    await worker.fetch(post('/internal/evaluation/trade/2026-12-01', makeTradeDay('2026-12-01')), env)
    for (const call of kv.put.mock.calls) expect(call.length).toBe(2)
  })
})

describe('policy', () => {
  it('appends entries with a later effective date and refuses the same or an earlier date', async () => {
    expect((await worker.fetch(post('/internal/evaluation/policy', makePolicy('2026-12-01')), env)).status).toBe(200)
    const same = await worker.fetch(
      post('/internal/evaluation/policy', makePolicy('2026-12-01', { capital: 30000 })),
      env,
    )
    expect(same.status).toBe(400)
    expect(await same.text()).toContain('not_later')
    expect((await worker.fetch(post('/internal/evaluation/policy', makePolicy('2026-11-20')), env)).status).toBe(400)
    expect(
      (
        await worker.fetch(
          post('/internal/evaluation/policy', makePolicy('2026-12-15', { reason: 'raise capital' })),
          env,
        )
      ).status,
    ).toBe(200)
    expect(JSON.parse(kv.store.get('eval:policy:2026-12-01')!).capital).toBe(20000)
  })

  it('requires a reason', async () => {
    const res = await worker.fetch(post('/internal/evaluation/policy', omit(makePolicy('2026-12-01'), 'reason')), env)
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('reason')
  })
})

describe('reads', () => {
  it('returns a stored record or null, and needs the secret', async () => {
    await worker.fetch(post('/internal/evaluation/trade/2026-12-01', makeClosedDay('2026-12-01')), env)
    const found = await worker.fetch(get('/internal/evaluation/trade/2026-12-01'), env)
    expect(((await found.json()) as { kind: string }).kind).toBe('closed')
    const missing = await worker.fetch(get('/internal/evaluation/trade/2026-11-30'), env)
    expect(await missing.json()).toBeNull()
    expect((await worker.fetch(get('/internal/evaluation/trade/2026-12-01', false), env)).status).toBe(401)
  })

  it('ledger lists every record with its stored hash, across pages, and needs the secret', async () => {
    kv = makeKv(2)
    env = makeEnv(kv)
    await worker.fetch(post('/internal/evaluation/policy', makePolicy('2026-12-01')), env)
    for (const d of ['2026-11-30', '2026-12-01', '2026-12-02']) {
      await worker.fetch(post(`/internal/evaluation/trade/${d}`, makeClosedDay(d)), env)
    }
    await worker.fetch(post('/internal/evaluation/rank/2026-12-02', makeRanking('2026-12-02', '2026-12-01')), env)

    const res = await worker.fetch(get('/internal/evaluation/ledger'), env)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      policy: { sha256: string | null }[]
      records: { kind: string; date: string; sha256: string | null }[]
    }
    expect(body.policy).toHaveLength(1)
    expect(body.records.filter((r) => r.kind === 'trade').map((r) => r.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ])
    expect(body.records.every((r) => typeof r.sha256 === 'string')).toBe(true)
    expect((await worker.fetch(get('/internal/evaluation/ledger', false), env)).status).toBe(401)
  })

  it('ledger reports an unparseable stored value as null so the audit can flag it', async () => {
    kv.store.set('eval:trade:2026-12-01', '{broken')
    const res = await worker.fetch(get('/internal/evaluation/ledger'), env)
    const body = (await res.json()) as { records: { record: unknown; sha256: string | null }[] }
    expect(body.records[0]).toMatchObject({ record: null, sha256: null })
  })
})

describe('public report', () => {
  it('is readable without the secret, is not cacheable, and holds no secret or hash', async () => {
    await worker.fetch(post('/internal/evaluation/policy', makePolicy('2026-12-01')), env)
    await worker.fetch(post('/internal/evaluation/trade/2026-12-01', makeTradeDay('2026-12-01')), env)
    await worker.fetch(post('/internal/evaluation/selection/2026-12-01', makeSelection('2026-12-01')), env)
    await worker.fetch(post('/internal/evaluation/rank/2026-11-30', makeRanking('2026-11-30', '2026-11-27')), env)
    await worker.fetch(post('/internal/evaluation/rank/2026-12-01', makeRanking('2026-12-01', '2026-11-30')), env)

    const res = await worker.fetch(get('/evaluation/report', false), env)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const text = await res.text()
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('sha256')
    const body = JSON.parse(text) as {
      policy: unknown[]
      days: unknown[]
      selections: unknown[]
      rankings: { date: string }[]
    }
    expect(body.policy).toHaveLength(1)
    expect(body.days).toHaveLength(1)
    expect(body.selections).toHaveLength(1)
    expect(body.rankings.map((r) => r.date)).toEqual(['2026-12-01']) // only the most recent
  })

  it('skips an invalid stored record, logs it without content, and still answers', async () => {
    kv.store.set('eval:trade:2026-12-01', JSON.stringify({ date: '2026-12-01', kind: SENTINEL }))
    await worker.fetch(post('/internal/evaluation/trade/2026-12-02', makeClosedDay('2026-12-02')), env)
    const res = await worker.fetch(get('/evaluation/report', false), env)
    const body = (await res.json()) as { days: { date: string }[] }
    expect(body.days.map((d) => d.date)).toEqual(['2026-12-02'])
    expect(warn).toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SENTINEL)
  })
})
