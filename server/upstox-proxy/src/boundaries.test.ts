import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import worker, { type Env } from './index'

// Boundary validation (spec 002 US3): each trust boundary accepts a valid payload
// and rejects a missing/mistyped one with a safe message that never echoes values.

const SECRET = 'scan-secret-for-tests'
const SENTINEL = 'SENTINEL-VALUE-MUST-NOT-LEAK'

function makeKv(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    put: vi.fn(async (k: string, v: string) => void store.set(k, v)),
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

function post(path: string, body: unknown, auth = false) {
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
function get(path: string, auth = false) {
  return new Request(`https://proxy.test${path}`, {
    headers: { Origin: 'https://app.test', ...(auth ? { Authorization: `Bearer ${SECRET}` } : {}) },
  })
}

let warn: MockInstance<typeof console.warn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('request bodies', () => {
  it('auth exchange: rejects missing/mistyped fields naming the field, never echoing values', async () => {
    const kv = makeKv()
    const res = await worker.fetch(post('/auth/exchange', { code: SENTINEL, redirect_uri: 5 }), makeEnv(kv))
    expect(res.status).toBe(400)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({
      error: 'invalid_request',
      issues: [{ path: 'redirect_uri', code: 'invalid_type' }],
    })
    expect(text).not.toContain(SENTINEL)

    const missing = await worker.fetch(post('/auth/exchange', {}), makeEnv(kv))
    expect(missing.status).toBe(400)
    expect(((await missing.json()) as { issues: { path: string }[] }).issues.map((i) => i.path).sort()).toEqual([
      'code',
      'redirect_uri',
    ])
  })

  it('auth exchange: valid body behaves as before (token persisted, upstream body relayed)', async () => {
    const kv = makeKv()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ access_token: 'tok', extra: 1 }), { status: 200 })),
    )
    const res = await worker.fetch(
      post('/auth/exchange', { code: 'c', redirect_uri: 'https://app.test/cb' }),
      makeEnv(kv),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ access_token: 'tok', extra: 1 })
    expect(JSON.parse(kv.store.get('token:upstox') ?? '{}').accessToken).toBe('tok')
  })

  it('auth exchange: invalid JSON is still invalid_json', async () => {
    const res = await worker.fetch(post('/auth/exchange', '{nope'), makeEnv(makeKv()))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_json' })
  })

  it('register-token: rejects missing token, accepts valid', async () => {
    const kv = makeKv()
    expect((await worker.fetch(post('/groww/register-token', {}), makeEnv(kv))).status).toBe(400)
    expect((await worker.fetch(post('/groww/register-token', { token: 7 }), makeEnv(kv))).status).toBe(400)
    expect(kv.put).not.toHaveBeenCalled()
    const ok = await worker.fetch(post('/groww/register-token', { token: 'g' }), makeEnv(kv))
    expect(ok.status).toBe(200)
    expect(JSON.parse(kv.store.get('token:groww') ?? '{}').accessToken).toBe('g')
  })

  it('internal screener publish: rejects a malformed result, stores a valid one', async () => {
    const kv = makeKv()
    const bad = await worker.fetch(post('/internal/screener', { generatedAt: 5, picks: 'x' }, true), makeEnv(kv))
    expect(bad.status).toBe(400)
    expect(kv.put).not.toHaveBeenCalled()
    const ok = await worker.fetch(
      post('/internal/screener', { generatedAt: '2026-01-01T00:00:00Z', picks: [], newsBySymbol: {} }, true),
      makeEnv(kv),
    )
    expect(ok.status).toBe(200)
    expect(JSON.parse(kv.store.get('screener:latest') ?? '{}').newsBySymbol).toEqual({})
  })

  it('internal paper write: rejects a ledger without date/books, accepts a valid one', async () => {
    const kv = makeKv()
    expect((await worker.fetch(post('/internal/paper/state', { ticks: 1 }, true), makeEnv(kv))).status).toBe(400)
    expect((await worker.fetch(post('/internal/paper/history', { date: 'x' }, true), makeEnv(kv))).status).toBe(400)
    expect(kv.put).not.toHaveBeenCalled()
    const state = { date: '2026-01-02', books: { a: { capital: 1, open: [], closed: [], traded: [] } }, ticks: 3 }
    expect((await worker.fetch(post('/internal/paper/state', state, true), makeEnv(kv))).status).toBe(200)
    expect(
      (await worker.fetch(post('/internal/paper/history', [{ date: '2026-01-02' }], true), makeEnv(kv))).status,
    ).toBe(200)
  })

  it('portfolio research: keeps its existing error code for a bad body', async () => {
    const kv = makeKv()
    const res = await worker.fetch(post('/api/portfolio-research', { isins: 'nope' }, true), makeEnv(kv))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'isins_must_be_array' })
  })
})

describe('upstream responses', () => {
  it('token exchange: a success body without access_token is an upstream failure (502), nothing stored', async () => {
    const kv = makeKv()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ unexpected: SENTINEL }), { status: 200 })),
    )
    const res = await worker.fetch(
      post('/auth/exchange', { code: 'c', redirect_uri: 'https://app.test/cb' }),
      makeEnv(kv),
    )
    expect(res.status).toBe(502)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ error: 'upstream_invalid_response' })
    expect(text).not.toContain(SENTINEL)
    expect(kv.put).not.toHaveBeenCalled()
    const logged = JSON.stringify(warn.mock.calls)
    expect(logged).toContain('boundary.invalid')
    expect(logged).not.toContain(SENTINEL)
  })

  it('token exchange: a non-JSON error body becomes a clean 502', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>bad gateway</html>', { status: 500 })),
    )
    const res = await worker.fetch(
      post('/auth/exchange', { code: 'c', redirect_uri: 'https://app.test/cb' }),
      makeEnv(makeKv()),
    )
    expect(res.status).toBe(502)
  })

  it('token exchange: an upstream error JSON is relayed unchanged', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'error', errors: [] }), { status: 401 })),
    )
    const res = await worker.fetch(
      post('/auth/exchange', { code: 'c', redirect_uri: 'https://app.test/cb' }),
      makeEnv(makeKv()),
    )
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ status: 'error', errors: [] })
  })
})

describe('KV reads (invalid value is treated as absent, logged without content)', () => {
  const validToken = JSON.stringify({ accessToken: 'tok', obtainedAt: 1 })

  it('/internal/token: valid token is returned', async () => {
    const res = await worker.fetch(get('/internal/token', true), makeEnv(makeKv({ 'token:upstox': validToken })))
    expect(await res.json()).toEqual({ provider: 'upstox', accessToken: 'tok', obtainedAt: 1 })
  })

  it('/internal/token: a corrupt upstox value falls through to groww, then to none', async () => {
    const corrupt = JSON.stringify({ accessToken: 5, secretish: SENTINEL })
    const fallThrough = await worker.fetch(
      get('/internal/token', true),
      makeEnv(makeKv({ 'token:upstox': corrupt, 'token:groww': validToken })),
    )
    expect(await fallThrough.json()).toMatchObject({ provider: 'groww', accessToken: 'tok' })

    const none = await worker.fetch(get('/internal/token', true), makeEnv(makeKv({ 'token:upstox': '{not json' })))
    expect(await none.json()).toEqual({ provider: null, accessToken: null })

    const logged = JSON.stringify(warn.mock.calls)
    expect(logged).toContain('kv.invalid_value')
    expect(
      warn.mock.calls.map((c: unknown[]) => (JSON.parse(String(c[0])) as { key_prefix: string }).key_prefix),
    ).toEqual(['token:', 'token:'])
    expect(logged).not.toContain(SENTINEL)
  })

  it('/screener/latest: valid is served, corrupt falls back to the empty result', async () => {
    const good = JSON.stringify({ generatedAt: 't', picks: [{ symbol: 'A' }] })
    expect(
      await (await worker.fetch(get('/screener/latest'), makeEnv(makeKv({ 'screener:latest': good })))).json(),
    ).toEqual({
      generatedAt: 't',
      picks: [{ symbol: 'A' }],
    })
    const bad = await worker.fetch(
      get('/screener/latest'),
      makeEnv(makeKv({ 'screener:latest': JSON.stringify({ picks: 3 }) })),
    )
    expect(await bad.json()).toEqual({ generatedAt: null, picks: [] })
  })

  it('portfolio research: a stored token that fails validation is reported, not crashed on', async () => {
    const kv = makeKv({ 'token:upstox': JSON.stringify({ nope: SENTINEL }) })
    const res = await worker.fetch(post('/api/portfolio-research', { isins: ['INE002A01018'] }, true), makeEnv(kv))
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ error: 'stored_token_invalid' })
    expect(text).not.toContain(SENTINEL)
  })
})
