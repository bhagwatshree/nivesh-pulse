import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker, { type Env } from './index'
import {
  makePolicy,
  makeRanking,
  makeSelection,
  makeTradeDay,
} from '../../../src/engine/evaluation/__fixtures__/ledger'

// The evaluation is a book apart from the multi-position paper trader (spec 003 FR-015, SC-007):
// its routes never touch a `paper:*` key, and the paper routes answer the same before and after.

const SECRET = 'scan-secret-for-tests'
const DATE = '2026-12-02'

function makeKv() {
  const store = new Map<string, string>()
  const touched: string[] = []
  return {
    store,
    touched,
    get: vi.fn(async (k: string) => {
      touched.push(k)
      return store.get(k) ?? null
    }),
    put: vi.fn(async (k: string, v: string) => {
      touched.push(k)
      store.set(k, v)
    }),
    list: vi.fn(async (opts: { prefix?: string }) => {
      touched.push(opts.prefix ?? '')
      return {
        keys: [...store.keys()]
          .filter((k) => k.startsWith(opts.prefix ?? ''))
          .sort()
          .map((name) => ({ name })),
        list_complete: true,
        cursor: '',
      }
    }),
  }
}

let kv: ReturnType<typeof makeKv>
let env: Env

const authed = (path: string, method: string, body?: unknown) =>
  new Request(`https://proxy.test${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: 'https://app.test', Authorization: `Bearer ${SECRET}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
const publicGet = (path: string) =>
  new Request(`https://proxy.test${path}`, { headers: { Origin: 'https://app.test' } })

async function runEvaluationRoutes() {
  const calls: Array<[string, string, unknown?]> = [
    ['/internal/evaluation/policy', 'POST', makePolicy('2026-12-01')],
    [`/internal/evaluation/rank/${DATE}`, 'POST', makeRanking(DATE, '2026-12-01')],
    [`/internal/evaluation/selection/${DATE}`, 'POST', makeSelection(DATE)],
    [`/internal/evaluation/trade/${DATE}`, 'POST', makeTradeDay(DATE)],
    ['/internal/evaluation/ledger', 'GET'],
    [`/internal/evaluation/trade/${DATE}`, 'GET'],
  ]
  for (const [path, method, body] of calls) {
    const response = await worker.fetch(authed(path, method, body), env)
    expect(response.status, `${method} ${path}`).toBe(200)
  }
  expect((await worker.fetch(publicGet('/evaluation/report'), env)).status).toBe(200)
}

beforeEach(() => {
  vi.useFakeTimers()
  // After the day's 15:47 IST settlement and well before any later open, so every write is accepted.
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

describe('evaluation is separate from the paper trader (FR-015, SC-007)', () => {
  it('never reads, lists or writes a paper:* key on any evaluation route', async () => {
    kv.store.set('paper:state', '{"date":"x"}')
    await runEvaluationRoutes()
    expect(kv.touched.length).toBeGreaterThan(0)
    expect(kv.touched.filter((k) => k.startsWith('paper:') || k === 'paper')).toEqual([])
  })

  it('leaves existing paper keys exactly as they were', async () => {
    kv.store.set('paper:state', '{"date":"2026-12-02","ticks":3}')
    kv.store.set('paper:history', '[{"date":"2026-12-01"}]')
    await runEvaluationRoutes()
    expect(kv.store.get('paper:state')).toBe('{"date":"2026-12-02","ticks":3}')
    expect(kv.store.get('paper:history')).toBe('[{"date":"2026-12-01"}]')
  })

  it('gives the same /paper/report bytes before and after evaluation records exist', async () => {
    kv.store.set('paper:state', '{"date":"2026-12-02","ticks":3,"books":{}}')
    kv.store.set('paper:history', '[]')
    const before = await (await worker.fetch(publicGet('/paper/report'), env)).text()
    await runEvaluationRoutes()
    const after = await (await worker.fetch(publicGet('/paper/report'), env)).text()
    expect(after).toBe(before)
  })

  it('keeps the evaluation routes off the paper path, and the paper routes working', async () => {
    const unknown = await worker.fetch(authed('/internal/paper/evaluation', 'GET'), env)
    expect(unknown.status).toBe(404)
    const state = await worker.fetch(authed('/internal/paper/state', 'GET'), env)
    expect(state.status).not.toBe(404)
    expect(Object.keys(Object.fromEntries(kv.store)).some((k) => k.startsWith('eval:'))).toBe(false)
  })

  it('stores evaluation data only under eval:* keys', async () => {
    await runEvaluationRoutes()
    expect([...kv.store.keys()].every((k) => k.startsWith('eval:'))).toBe(true)
  })
})
